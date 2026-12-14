import { Injectable } from "@nestjs/common";
import {
  canTransitionCountry,
  type ChangeCommercialModelInput,
  type ChangeCountryStatusInput,
  type CreateCountryInput,
  type PublicCountry,
  type RegisteredFulfilmentInput,
  type UpdateCountryInput,
  wholesaleSettings,
} from "../../shared";

import type { AuthPrincipal, RequestMeta } from "../../common/auth/auth-principal";
import { Errors } from "../../common/http/app-exception";
import { programmeAgreementsFor, standardAgreementsFor } from "../../database/agreements/standard-agreements";
import { PrismaService } from "../../database/prisma.service";
import type { Prisma } from "../../generated/prisma/client";
import { AuditService } from "../../infrastructure/audit/audit.service";
import { type CountryRecord, CountriesRepository } from "./countries.repository";

@Injectable()
export class CountriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly countries: CountriesRepository,
    private readonly audit: AuditService,
  ) {}

  async listLive(): Promise<PublicCountry[]> {
    const live = await this.countries.listByStatus("LIVE");
    return live.map(toPublic);
  }

  listAll(): Promise<CountryRecord[]> {
    return this.countries.listAll();
  }

  async get(code: string): Promise<CountryRecord> {
    const country = await this.countries.findByCode(code);
    if (!country) {
      throw Errors.notFound("Country not found.");
    }
    return country;
  }

  create(input: CreateCountryInput, actor: AuthPrincipal, meta: RequestMeta): Promise<CountryRecord> {
    return this.prisma.$transaction(async (tx) => {
      const created = await this.countries.insert({ ...input, status: "PROSPECTIVE" }, tx);
      if (!created) {
        throw Errors.countryExists();
      }
      await tx.legalDocument.createMany({ data: standardAgreementsFor(created.code).map((agreement) => ({ ...agreement, createdBy: actor.userId })), skipDuplicates: true });
      await this.audit.record(
        { actor: { userId: actor.userId, role: actor.role }, action: "country.created", resourceType: "country", resourceId: created.code, countryCode: created.code, after: created, meta },
        tx,
      );
      return created;
    });
  }

  update(code: string, input: UpdateCountryInput, actor: AuthPrincipal, meta: RequestMeta): Promise<CountryRecord> {
    return this.prisma.$transaction(async (tx) => {
      const before = await this.requireForUpdate(code, tx);
      const testVendorId = input.config?.partners.mysteryVendorId;
      if (testVendorId && !(await tx.vendor.findFirst({ where: { id: testVendorId, countryCode: code, isTestAccount: true }, select: { id: true } }))) {
        throw Errors.validation({ "config.partners.mysteryVendorId": ["Use an internal test vendor account in this country"] });
      }
      const updated = await this.countries.update(code, input, tx);
      await this.audit.record(
        { actor: { userId: actor.userId, role: actor.role }, action: "country.updated", resourceType: "country", resourceId: code, countryCode: code, before, after: updated, meta },
        tx,
      );
      return updated;
    });
  }

  changeStatus(code: string, input: ChangeCountryStatusInput, actor: AuthPrincipal, meta: RequestMeta): Promise<CountryRecord> {
    return this.prisma.$transaction(async (tx) => {
      const before = await this.requireForUpdate(code, tx);
      if (!canTransitionCountry(before.status, input.status)) {
        throw Errors.invalidTransition(`A ${before.status.toLowerCase()} country cannot move to ${input.status.toLowerCase()}.`);
      }
      const updated = await this.countries.update(code, { status: input.status, statusReason: input.reason, statusChangedAt: new Date() }, tx);
      await this.audit.record(
        {
          actor: { userId: actor.userId, role: actor.role },
          action: "country.status_changed",
          resourceType: "country",
          resourceId: code,
          countryCode: code,
          before: { status: before.status },
          after: { status: updated.status, reason: input.reason },
          meta,
        },
        tx,
      );
      return updated;
    });
  }

  changeCommercialModel(code: string, input: ChangeCommercialModelInput, actor: AuthPrincipal, meta: RequestMeta): Promise<CountryRecord> {
    return this.prisma.$transaction(async (tx) => {
      const before = await this.requireForUpdate(code, tx);
      if (before.commercialModel === input.commercialModel) {
        return before;
      }
      if (input.commercialModel === "FULFILMENT") {
        await this.closeWholesale(code, tx);
      }
      const updated = await this.countries.update(code, { commercialModel: input.commercialModel }, tx);
      if (input.commercialModel === "WHOLESALE") {
        const agreements = programmeAgreementsFor(code, wholesaleSettings(updated.config));
        await tx.legalDocument.createMany({ data: agreements.map((agreement) => ({ ...agreement, createdBy: actor.userId })), skipDuplicates: true });
      }
      await this.audit.record(
        {
          actor: { userId: actor.userId, role: actor.role },
          action: "country.commercial_model_changed",
          resourceType: "country",
          resourceId: code,
          countryCode: code,
          before: { commercialModel: before.commercialModel },
          after: { commercialModel: updated.commercialModel, reason: input.reason },
          meta,
        },
        tx,
      );
      return updated;
    });
  }

  private async closeWholesale(code: string, tx: Prisma.TransactionClient): Promise<void> {
    const posygoStock = await tx.stockLot.count({
      where: { owner: "POSYGO", settledAt: null, warehouse: { countryCode: code }, OR: [{ quantityAvailable: { gt: 0 } }, { quantityReserved: { gt: 0 } }] },
    });
    if (posygoStock > 0) {
      throw Errors.invalidTransition("Posygo still holds stock it bought in this country. Sell or settle it before stopping wholesale.");
    }
    const openOrders = await tx.purchaseOrder.count({ where: { countryCode: code, status: { in: ["DRAFT", "SENT", "ACCEPTED"] } } });
    if (openOrders > 0) {
      throw Errors.invalidTransition("Close or cancel this country's open purchase orders first.");
    }
    await tx.vendorCountry.updateMany({ where: { countryCode: code, commercialModel: "WHOLESALE" }, data: { commercialModel: "FULFILMENT" } });
  }

  setRegisteredFulfilment(code: string, input: RegisteredFulfilmentInput, actor: AuthPrincipal, meta: RequestMeta): Promise<CountryRecord> {
    return this.prisma.$transaction(async (tx) => {
      const before = await this.requireForUpdate(code, tx);
      if (before.commercialModel !== "WHOLESALE") {
        throw Errors.invalidTransition("Only wholesale countries can let VAT-registered sellers use fulfilment.");
      }
      const settings = wholesaleSettings(before.config);
      if (settings.registeredSellersMayFulfil === input.allowed) {
        return before;
      }
      const updated = await this.countries.update(code, { config: { ...before.config, wholesale: { ...settings, registeredSellersMayFulfil: input.allowed } } }, tx);
      await this.audit.record(
        {
          actor: { userId: actor.userId, role: actor.role },
          action: "country.registered_fulfilment_changed",
          resourceType: "country",
          resourceId: code,
          countryCode: code,
          before: { registeredSellersMayFulfil: settings.registeredSellersMayFulfil },
          after: { registeredSellersMayFulfil: input.allowed, reason: input.reason },
          meta,
        },
        tx,
      );
      return updated;
    });
  }

  private async requireForUpdate(code: string, executor: Parameters<CountriesRepository["findByCode"]>[1]): Promise<CountryRecord> {
    const country = await this.countries.findByCode(code, executor);
    if (!country) {
      throw Errors.notFound("Country not found.");
    }
    return country;
  }
}

function toPublic(country: CountryRecord): PublicCountry {
  return {
    code: country.code,
    name: country.name,
    currency: country.currency,
    status: country.status,
    commercialModel: country.commercialModel,
    locale: country.config.locale,
    measurementSystem: country.config.measurementSystem,
  };
}

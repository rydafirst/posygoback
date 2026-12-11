import { Injectable } from "@nestjs/common";

import type { AuthPrincipal, RequestMeta } from "../../../common/auth/auth-principal";
import type { SellerCountry } from "../../../common/auth/selected-country";
import { Errors } from "../../../common/http/app-exception";
import { PrismaService } from "../../../database/prisma.service";
import type { Prisma } from "../../../generated/prisma/client";
import { AuditService } from "../../../infrastructure/audit/audit.service";
import { sellerModel } from "../../stock/wholesale/seller-model";
import { SELLER_REQUIREMENTS, type SaveSellerRequirementsInput, type SellerRequirementsView, sellerRequirementsFor, sellerRequirementsView } from "../../../shared";

type Reader = PrismaService | Prisma.TransactionClient;

@Injectable()
export class SellerRequirementsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  view(country: SellerCountry): Promise<SellerRequirementsView> {
    return this.load(this.prisma, country.vendorId, country.countryCode);
  }

  async save(principal: AuthPrincipal, country: SellerCountry, input: SaveSellerRequirementsInput, meta: RequestMeta): Promise<SellerRequirementsView> {
    const needed = new Set(sellerRequirementsFor(country.countryCode, await sellerModel(this.prisma, country.vendorId, country.countryCode)));
    const stray = input.answers.find((answer) => !needed.has(answer.key));
    if (stray) {
      throw Errors.validation({ answers: [`${SELLER_REQUIREMENTS[stray.key].label} isn't needed here`] });
    }
    await this.assertVerifiedVatUnchanged(country, input);
    await this.prisma.$transaction(async (tx) => {
      for (const answer of input.answers) {
        const value = answer.notRequired ? null : (answer.value ?? null);
        const where = { vendorId_countryCode_key: { vendorId: country.vendorId, countryCode: country.countryCode, key: answer.key } };
        await tx.vendorCountryRequirement.upsert({
          where,
          create: { vendorId: country.vendorId, countryCode: country.countryCode, key: answer.key, value, notRequired: answer.notRequired, updatedBy: principal.userId },
          update: { value, notRequired: answer.notRequired, updatedBy: principal.userId },
        });
      }
      await this.audit.record(
        {
          actor: { userId: principal.userId, role: principal.role },
          action: "vendor.requirements_saved",
          resourceType: "vendor",
          resourceId: country.vendorId,
          vendorId: country.vendorId,
          countryCode: country.countryCode,
          after: { keys: input.answers.map((answer) => answer.key) },
          meta,
        },
        tx,
      );
    });
    return this.view(country);
  }

  async assertComplete(tx: Prisma.TransactionClient, vendorId: string, countryCode: string): Promise<void> {
    const view = await this.load(tx, vendorId, countryCode);
    const missing = view.requirements.filter((requirement) => !requirement.provided);
    if (missing.length > 0) {
      throw Errors.invalidTransition(`Before sending stock here, add your selling details in Settings, Countries: ${missing.map((requirement) => requirement.label).join(", ")}.`);
    }
  }

  private async assertVerifiedVatUnchanged(country: SellerCountry, input: SaveSellerRequirementsInput): Promise<void> {
    const vat = input.answers.find((answer) => answer.key === "UK_VAT");
    if (!vat) {
      return;
    }
    const where = { vendorId_countryCode: { vendorId: country.vendorId, countryCode: country.countryCode } };
    const [entry, stored] = await Promise.all([
      this.prisma.vendorCountry.findUnique({ where, select: { vatVerifiedAt: true } }),
      this.prisma.vendorCountryRequirement.findUnique({ where: { vendorId_countryCode_key: { ...where.vendorId_countryCode, key: "UK_VAT" } }, select: { value: true } }),
    ]);
    if (entry?.vatVerifiedAt && stored?.value !== vat.value) {
      throw Errors.validation({ answers: ["We've verified your VAT number. Contact us to change it."] });
    }
  }

  private async load(reader: Reader, vendorId: string, countryCode: string): Promise<SellerRequirementsView> {
    const stored = await reader.vendorCountryRequirement.findMany({ where: { vendorId, countryCode }, select: { key: true, value: true, notRequired: true } });
    return sellerRequirementsView(countryCode, stored, await sellerModel(reader, vendorId, countryCode));
  }
}

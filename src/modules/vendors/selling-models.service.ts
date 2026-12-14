import { Injectable } from "@nestjs/common";

import type { AuthPrincipal, RequestMeta } from "../../common/auth/auth-principal";
import { Errors } from "../../common/http/app-exception";
import { PrismaService } from "../../database/prisma.service";
import { AuditService } from "../../infrastructure/audit/audit.service";
import { type ChangeSellingModelInput, offersWholesale, type VendorSellingModelView } from "../../shared";
import { ownStockBlockingSwitch, wholesaleTiesBlockingSwitch } from "../stock/wholesale/seller-model";

@Injectable()
export class SellingModelsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  change(principal: AuthPrincipal, vendorId: string, countryCode: string, input: ChangeSellingModelInput, meta: RequestMeta): Promise<VendorSellingModelView> {
    return this.prisma.$transaction(async (tx) => {
      const entry = await tx.vendorCountry.findUnique({
        where: { vendorId_countryCode: { vendorId, countryCode } },
        select: { commercialModel: true, country: { select: { commercialModel: true } } },
      });
      if (!entry) {
        throw Errors.notFound("This seller doesn't sell in that country.");
      }
      const wholesaleOffered = offersWholesale(entry.country.commercialModel);
      if (entry.commercialModel === input.model) {
        return { countryCode, model: entry.commercialModel, wholesaleOffered };
      }
      if (input.model === "WHOLESALE" && !wholesaleOffered) {
        throw Errors.invalidTransition("Posygo doesn't buy stock in this country yet. Turn on wholesale for the country first.");
      }
      const blocked = input.model === "WHOLESALE" ? await ownStockBlockingSwitch(tx, vendorId, countryCode) : await wholesaleTiesBlockingSwitch(tx, vendorId, countryCode);
      if (blocked) {
        throw Errors.invalidTransition(blocked);
      }
      await tx.vendorCountry.update({ where: { vendorId_countryCode: { vendorId, countryCode } }, data: { commercialModel: input.model } });
      await this.audit.record(
        {
          actor: { userId: principal.userId, role: principal.role },
          action: "vendor.selling_model_changed",
          resourceType: "vendor",
          resourceId: vendorId,
          vendorId,
          countryCode,
          before: { model: entry.commercialModel },
          after: { model: input.model, reason: input.reason },
          meta,
        },
        tx,
      );
      return { countryCode, model: input.model, wholesaleOffered };
    });
  }
}

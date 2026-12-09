import { Injectable } from "@nestjs/common";

import type { AuthPrincipal, RequestMeta } from "../../../common/auth/auth-principal";
import { Errors } from "../../../common/http/app-exception";
import { PrismaService } from "../../../database/prisma.service";
import { AuditService } from "../../../infrastructure/audit/audit.service";
import type { HeldStockLotView, WriteOffHeldStockInput } from "../../../shared";
import { heldStock, ReservedStockError, writeOffHeldStock } from "./held-stock";

@Injectable()
export class HeldStockService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  list(countryCode: string): Promise<HeldStockLotView[]> {
    return heldStock(this.prisma, countryCode);
  }

  async writeOff(principal: AuthPrincipal, countryCode: string, input: WriteOffHeldStockInput, meta: RequestMeta): Promise<HeldStockLotView[]> {
    const before = await this.list(countryCode);
    let units: number;
    try {
      units = await writeOffHeldStock(this.prisma, countryCode, input.reason, principal.userId);
    } catch (error) {
      if (error instanceof ReservedStockError) {
        throw Errors.invalidTransition(error.message);
      }
      throw error;
    }
    await this.audit.record({
      actor: { userId: principal.userId, role: principal.role },
      action: "country.stock_written_off",
      resourceType: "country",
      resourceId: countryCode,
      countryCode,
      after: { reason: input.reason, units, lots: before.map((lot) => ({ code: lot.lotCode, vendor: lot.vendorName, units: lot.available })) },
      meta,
    });
    return this.list(countryCode);
  }
}

import { Injectable } from "@nestjs/common";

import type { AuthPrincipal, RequestMeta } from "../../../../common/auth/auth-principal";
import { Errors } from "../../../../common/http/app-exception";
import { lockRow, PrismaService } from "../../../../database/prisma.service";
import type { Prisma } from "../../../../generated/prisma/client";
import { AuditService } from "../../../../infrastructure/audit/audit.service";
import { type LotSettlementInput, SETTLEMENT_ALERT_DAYS, type SettlementLotView } from "../../../../shared";
import { StaffAlertsService } from "../../../notifications/staff-alerts.service";
import { lotCost } from "./lot-cost";
import { SupplierLedgerService } from "./supplier-ledger.service";

const DAY_MS = 86_400_000;
const LIST_LIMIT = 200;
const HELD: Prisma.StockLotWhereInput = { OR: [{ quantityAvailable: { gt: 0 } }, { quantityReserved: { gt: 0 } }] };

@Injectable()
export class SettlementDeadlinesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: SupplierLedgerService,
    private readonly staffAlerts: StaffAlertsService,
    private readonly audit: AuditService,
  ) {}

  async alertDue(now: Date = new Date()): Promise<number> {
    let alerted = 0;
    for (const [index, days] of SETTLEMENT_ALERT_DAYS.entries()) {
      const level = index + 1;
      const lots = await this.prisma.stockLot.findMany({
        where: { owner: "POSYGO", settledAt: null, settleBy: { lte: new Date(now.getTime() + days * DAY_MS) }, settlementAlerts: { lt: level }, ...HELD },
        select: { id: true, code: true, warehouse: { select: { countryCode: true } } },
        take: LIST_LIMIT,
      });
      if (lots.length === 0) {
        continue;
      }
      await this.prisma.stockLot.updateMany({ where: { id: { in: lots.map((lot) => lot.id) } }, data: { settlementAlerts: level } });
      await this.staffAlerts.raise("settlementDue", {
        countryCode: lots[0]!.warehouse.countryCode,
        title: `Wholesale stock due for settlement within ${days} days`,
        body: `${lots.length} lots need a decision: pay the supplier for what's left, or send it back. First: ${lots[0]!.code}.`,
      });
      alerted += lots.length;
    }
    return alerted;
  }

  async lotsDue(filter: { vendorId?: string; countryCode?: string; withinDays: number }): Promise<SettlementLotView[]> {
    const lots = await this.prisma.stockLot.findMany({
      where: {
        owner: "POSYGO",
        settledAt: null,
        settleBy: { lte: new Date(Date.now() + filter.withinDays * DAY_MS) },
        ...(filter.vendorId ? { vendorId: filter.vendorId } : {}),
        ...(filter.countryCode ? { warehouse: { countryCode: filter.countryCode } } : {}),
        ...HELD,
      },
      include: { product: { select: { name: true } }, vendor: { select: { businessName: true } }, warehouse: { select: { countryCode: true } } },
      orderBy: { settleBy: "asc" },
      take: LIST_LIMIT,
    });
    const views: SettlementLotView[] = [];
    for (const lot of lots) {
      const cost = await lotCost(this.prisma, lot.id);
      views.push({
        lotId: lot.id,
        lotCode: lot.code,
        vendorId: lot.vendorId,
        vendorName: lot.vendor.businessName,
        productName: lot.product.name,
        countryCode: lot.warehouse.countryCode,
        unsold: lot.quantityAvailable + lot.quantityReserved,
        unitCostMinor: cost?.unitCostMinor ?? 0,
        currency: cost?.currency ?? "",
        settleBy: lot.settleBy!.toISOString(),
      });
    }
    return views;
  }

  async decide(principal: AuthPrincipal, lotId: string, input: LotSettlementInput, meta: RequestMeta): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const lot = (await lockRow(tx, "stockLots", lotId)) ? await tx.stockLot.findUnique({ where: { id: lotId }, include: { warehouse: { select: { countryCode: true } } } }) : null;
      if (!lot || lot.owner !== "POSYGO") {
        throw Errors.notFound();
      }
      if (lot.settledAt) {
        throw Errors.invalidTransition("This stock has already been settled.");
      }
      if (input.decision === "RETURN" && lot.quantityReserved > 0) {
        throw Errors.invalidTransition("Some of this stock is held for open orders. Wait for them to ship, then send the rest back.");
      }
      if (input.decision === "BUY_OUT") {
        await this.ledger.buyOut(tx, lot, lot.warehouse.countryCode, principal.userId);
      }
      await tx.stockLot.update({ where: { id: lotId }, data: { settledAt: new Date(), settlement: input.decision === "BUY_OUT" ? "BOUGHT_OUT" : "RETURNED" } });
      await this.audit.record(
        {
          actor: { userId: principal.userId, role: principal.role },
          action: input.decision === "BUY_OUT" ? "wholesale.lot_bought_out" : "wholesale.lot_returned",
          resourceType: "stock_lot",
          resourceId: lotId,
          vendorId: lot.vendorId,
          countryCode: lot.warehouse.countryCode,
          after: { units: lot.quantityAvailable + lot.quantityReserved },
          meta,
        },
        tx,
      );
    });
  }
}

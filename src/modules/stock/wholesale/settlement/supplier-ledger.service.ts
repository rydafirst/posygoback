import { randomUUID } from "node:crypto";

import { Injectable, Logger } from "@nestjs/common";

import type { AuthPrincipal, RequestMeta } from "../../../../common/auth/auth-principal";
import { Errors } from "../../../../common/http/app-exception";
import { type DatabaseClient, PrismaService } from "../../../../database/prisma.service";
import type { Prisma } from "../../../../generated/prisma/client";
import { AuditService } from "../../../../infrastructure/audit/audit.service";
import type { SupplierAdjustmentInput } from "../../../../shared";
import { WholesaleCountriesService } from "../wholesale-countries.service";
import { lotCost } from "./lot-cost";

@Injectable()
export class SupplierLedgerService {
  private readonly logger = new Logger(SupplierLedgerService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly countries: WholesaleCountriesService,
    private readonly audit: AuditService,
  ) {}

  async recordShipped(storefrontOrderId: string): Promise<number> {
    const order = await this.prisma.storefrontOrder.findUnique({
      where: { id: storefrontOrderId },
      select: { id: true, vendorId: true, countryCode: true, sellerOfRecord: true, fulfilmentOrderId: true, returnsUntil: true },
    });
    if (!order || order.sellerOfRecord !== "POSYGO" || !order.fulfilmentOrderId) {
      return 0;
    }
    const allocations = await this.prisma.orderAllocation.findMany({
      where: { orderId: order.fulfilmentOrderId, releasedAt: null, lot: { owner: "POSYGO" } },
      select: { id: true, quantity: true, lot: { select: { id: true, productId: true } } },
    });
    const payableAt = order.returnsUntil ?? new Date();
    let recorded = 0;
    for (const allocation of allocations) {
      const cost = await lotCost(this.prisma, allocation.lot.id);
      if (!cost) {
        this.logger.error(`No purchase price for lot ${allocation.lot.id} on storefront order ${order.id}`);
        continue;
      }
      const created = await this.prisma.supplierLedgerEntry.createMany({
        data: [
          {
            vendorId: order.vendorId,
            countryCode: order.countryCode,
            currency: cost.currency,
            type: "UNIT_SOLD",
            amountMinor: BigInt(cost.unitCostMinor * allocation.quantity),
            quantity: allocation.quantity,
            productId: allocation.lot.productId,
            stockLotId: allocation.lot.id,
            storefrontOrderId: order.id,
            idempotencyKey: `sold:${allocation.id}`,
            payableAt,
          },
        ],
        skipDuplicates: true,
      });
      recorded += created.count;
    }
    return recorded;
  }

  async reverseReturned(storefrontOrderId: string): Promise<number> {
    const sold = await this.prisma.supplierLedgerEntry.findMany({ where: { storefrontOrderId, type: "UNIT_SOLD" } });
    const now = new Date();
    const created = await this.prisma.supplierLedgerEntry.createMany({
      data: sold.map((entry) => ({
        vendorId: entry.vendorId,
        countryCode: entry.countryCode,
        currency: entry.currency,
        type: "RETURN_REVERSAL" as const,
        amountMinor: -entry.amountMinor,
        quantity: entry.quantity,
        productId: entry.productId,
        stockLotId: entry.stockLotId,
        storefrontOrderId,
        idempotencyKey: `returned:${entry.id}`,
        payableAt: entry.statementId ? now : entry.payableAt,
      })),
      skipDuplicates: true,
    });
    return created.count;
  }

  async buyOut(
    tx: Prisma.TransactionClient,
    lot: { id: string; vendorId: string; productId: string; quantityAvailable: number; quantityReserved: number },
    countryCode: string,
    actorId: string,
  ): Promise<void> {
    const units = lot.quantityAvailable + lot.quantityReserved;
    const cost = await lotCost(tx, lot.id);
    if (!cost) {
      throw Errors.invalidTransition("This stock has no purchase price, so it can't be bought out.");
    }
    if (units > 0) {
      await tx.supplierLedgerEntry.create({
        data: {
          vendorId: lot.vendorId,
          countryCode,
          currency: cost.currency,
          type: "UNSOLD_BUYOUT",
          amountMinor: BigInt(cost.unitCostMinor * units),
          quantity: units,
          productId: lot.productId,
          stockLotId: lot.id,
          idempotencyKey: `buyout:${lot.id}`,
          createdBy: actorId,
        },
      });
    }
  }

  async adjust(principal: AuthPrincipal, input: SupplierAdjustmentInput, meta: RequestMeta): Promise<void> {
    const wholesale = await this.countries.require(input.countryCode);
    const supplier = await this.prisma.vendorCountry.findUnique({ where: { vendorId_countryCode: { vendorId: input.vendorId, countryCode: wholesale.code } }, select: { vendorId: true } });
    if (!supplier) {
      throw Errors.validation({ vendorId: ["This seller doesn't supply this country"] });
    }
    const amountMinor = BigInt(input.direction === "OWE_MORE" ? input.amountMinor : -input.amountMinor);
    await this.prisma.$transaction(async (tx) => {
      const entry = await tx.supplierLedgerEntry.create({
        data: {
          vendorId: input.vendorId,
          countryCode: wholesale.code,
          currency: wholesale.currency,
          type: input.type,
          amountMinor,
          idempotencyKey: `adjust:${randomUUID()}`,
          note: input.note,
          createdBy: principal.userId,
        },
      });
      await this.audit.record(
        {
          actor: { userId: principal.userId, role: principal.role },
          action: "supplier.adjusted",
          resourceType: "supplier_ledger_entry",
          resourceId: entry.id,
          vendorId: input.vendorId,
          countryCode: wholesale.code,
          after: { type: input.type, amountMinor: Number(amountMinor), note: input.note },
          meta,
        },
        tx,
      );
    });
  }

  async nextPayableAt(vendorId: string, countryCode: string, now: Date = new Date()): Promise<Date | null> {
    const due = await this.prisma.supplierLedgerEntry.aggregate({ where: { vendorId, countryCode, statementId: null, type: "UNIT_SOLD" }, _min: { payableAt: true } });
    const first = due._min.payableAt;
    return first ? new Date(Math.max(first.getTime(), now.getTime())) : null;
  }

  async openBalance(vendorId: string, countryCode: string, client: DatabaseClient = this.prisma): Promise<number> {
    const sum = await client.supplierLedgerEntry.aggregate({ where: { vendorId, countryCode, statementId: null }, _sum: { amountMinor: true } });
    return Number(sum._sum.amountMinor ?? 0n);
  }
}

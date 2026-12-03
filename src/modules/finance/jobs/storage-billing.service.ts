import { createHash } from "node:crypto";

import { Injectable, Logger } from "@nestjs/common";
import type { Prisma } from "../../../generated/prisma/client";

import { addDays, startOfUtcDay } from "../../../common/dates";
import { AppException } from "../../../common/http/app-exception";
import { PrismaService } from "../../../database/prisma.service";
import { AuditService, SYSTEM_ACTOR } from "../../../infrastructure/audit/audit.service";
import { ERROR_CODES, Money } from "../../../shared";
import { PartnerEarningsService } from "../../partners/ledger/partner-earnings.service";
import { closeEmptyBoxes } from "../../stock/storage/close-empty-boxes";
import { FeeSchedulesService } from "../fees/fee-schedules.service";
import { FinanceEmails } from "../finance-emails";
import { WalletAlertsService } from "../wallets/wallet-alerts.service";
import { WalletLedgerService } from "../wallets/wallet-ledger.service";

export const BILLING_CYCLE_DAYS = 30;

const VENDOR_OWNED = { inbound: { purchaseOrderId: null } };
const POSYGO_OWNED = { inbound: { purchaseOrderId: { not: null } } };

export interface BillingRunSummary {
  vendorsCharged: number;
  vendorsOverdue: number;
  boxesBilled: number;
}

function digest(parts: string[]): string {
  return createHash("sha256").update(parts.sort().join("|")).digest("hex").slice(0, 32);
}

export { addDays, startOfUtcDay };

interface BillableAccount {
  vendorId: string;
  countryCode: string;
  currency: string;
}

@Injectable()
export class StorageBillingService {
  private readonly logger = new Logger(StorageBillingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: WalletLedgerService,
    private readonly fees: FeeSchedulesService,
    private readonly alerts: WalletAlertsService,
    private readonly earnings: PartnerEarningsService,
    private readonly audit: AuditService,
  ) {}

  async run(today: Date = startOfUtcDay(new Date())): Promise<BillingRunSummary> {
    const due = await this.prisma.storageBox.findMany({
      where: { removedAt: null, nextBillingDate: { lte: today }, ...VENDOR_OWNED },
      distinct: ["vendorId", "warehouseId"],
      select: { vendorId: true, warehouse: { select: { countryCode: true, country: { select: { currency: true } } } } },
    });
    const accounts = new Map(
      due.map((box) => [`${box.vendorId}:${box.warehouse.countryCode}`, { vendorId: box.vendorId, countryCode: box.warehouse.countryCode, currency: box.warehouse.country.currency }]),
    );
    const summary: BillingRunSummary = { vendorsCharged: 0, vendorsOverdue: 0, boxesBilled: 0 };
    for (const account of accounts.values()) {
      try {
        const billed = await this.billVendor(account, today);
        summary.boxesBilled += billed > 0 ? billed : 0;
        summary.vendorsCharged += billed > 0 ? 1 : 0;
        summary.vendorsOverdue += billed < 0 ? 1 : 0;
      } catch (error) {
        this.logger.error(`Storage billing failed for vendor ${account.vendorId} in ${account.countryCode}: ${String(error)}`);
      }
    }
    summary.boxesBilled += await this.creditPosygoStorage(today);
    return summary;
  }

  private async creditPosygoStorage(today: Date): Promise<number> {
    const due = { removedAt: null, nextBillingDate: { lte: today }, ...POSYGO_OWNED };
    const hubs = await this.prisma.storageBox.findMany({
      where: due,
      distinct: ["vendorId", "warehouseId"],
      select: { vendorId: true, warehouseId: true, warehouse: { select: { countryCode: true } } },
    });
    for (const hub of hubs) {
      await closeEmptyBoxes(this.prisma, hub.vendorId, hub.warehouseId);
    }
    let credited = 0;
    for (const countryCode of new Set(hubs.map((hub) => hub.warehouse.countryCode))) {
      try {
        credited += await this.creditCountry(countryCode, { ...due, warehouse: { countryCode } }, today);
      } catch (error) {
        this.logger.error(`Posygo storage earnings failed in ${countryCode}: ${String(error)}`);
      }
    }
    return credited;
  }

  private async creditCountry(countryCode: string, due: Prisma.StorageBoxWhereInput, today: Date): Promise<number> {
    const { schedule } = await this.fees.active(countryCode);
    const boxes = await this.prisma.storageBox.findMany({ where: due });
    if (boxes.length === 0) {
      return 0;
    }
    const runKey = `posygo-storage:${today.toISOString().slice(0, 10)}:${digest(boxes.map((box) => `${box.id}@${box.nextBillingDate!.toISOString()}`))}`;
    await this.prisma.$transaction(async (tx) => {
      await this.earnings.storageBilled(
        tx,
        schedule,
        boxes.filter((box) => schedule.monthlyStorage[box.tier] !== null),
        runKey,
      );
      for (const box of boxes) {
        await tx.storageBox.update({ where: { id: box.id }, data: { nextBillingDate: addDays(box.nextBillingDate!, BILLING_CYCLE_DAYS) } });
      }
    });
    return boxes.length;
  }

  private async billVendor({ vendorId, countryCode, currency }: BillableAccount, today: Date): Promise<number> {
    const { schedule } = await this.fees.active(countryCode);
    const due = { vendorId, removedAt: null, nextBillingDate: { lte: today }, warehouse: { countryCode }, ...VENDOR_OWNED };
    const hubs = await this.prisma.storageBox.findMany({ where: due, distinct: ["warehouseId"], select: { warehouseId: true } });
    for (const { warehouseId } of hubs) {
      await closeEmptyBoxes(this.prisma, vendorId, warehouseId);
    }
    const boxes = await this.prisma.storageBox.findMany({ where: due });
    const billable = boxes.filter((box) => schedule.monthlyStorage[box.tier] !== null);
    const amountMinor = billable.reduce((total, box) => total + (schedule.monthlyStorage[box.tier] ?? 0), 0);
    if (billable.length === 0 || amountMinor === 0) {
      return 0;
    }
    const wallet = await this.ledger.walletFor(this.prisma, vendorId, currency);
    const runKey = `storage:${today.toISOString().slice(0, 10)}:${digest(billable.map((box) => `${box.id}@${box.nextBillingDate!.toISOString()}`))}`;
    try {
      const posting = await this.prisma.$transaction(async (tx) => {
        const result = await this.ledger.post(tx, wallet.id, {
          type: "STORAGE",
          amountMinor,
          description: `Storage for ${billable.length} ${billable.length === 1 ? "box" : "boxes"}`,
          idempotencyKey: runKey,
          reference: { type: "storage_run", id: today.toISOString().slice(0, 10) },
        });
        if (result.duplicate) {
          return result;
        }
        await this.earnings.storageBilled(tx, schedule, billable, `${runKey}:${vendorId}`);
        for (const box of billable) {
          await tx.storageBox.update({ where: { id: box.id }, data: { nextBillingDate: addDays(box.nextBillingDate!, BILLING_CYCLE_DAYS) } });
        }
        if (result.wallet.status === "STORAGE_OVERDUE") {
          await tx.wallet.update({ where: { id: wallet.id }, data: { status: "ACTIVE", overdueSince: null } });
        }
        return result;
      });
      await this.alerts.afterPosting(posting);
      return billable.length;
    } catch (error) {
      if (!(error instanceof AppException) || (error.code !== ERROR_CODES.insufficientFunds && error.code !== ERROR_CODES.walletUnavailable)) {
        throw error;
      }
      await this.markOverdue(wallet.id, vendorId, amountMinor, currency);
      return -1;
    }
  }

  private async markOverdue(walletId: string, vendorId: string, amountMinor: number, currency: string): Promise<void> {
    const flipped = await this.prisma.wallet.updateMany({ where: { id: walletId, status: "ACTIVE" }, data: { status: "STORAGE_OVERDUE", overdueSince: new Date() } });
    if (flipped.count === 0) {
      return;
    }
    await this.audit.record({ actor: SYSTEM_ACTOR, action: "wallet.storage_overdue", resourceType: "wallet", resourceId: walletId, vendorId, after: { amountMinor } });
    const due = Money.of(amountMinor, currency).format("en-GB");
    await this.alerts.notifyOwner(vendorId, (to, webUrl) => FinanceEmails.storageOverdue(to, due, webUrl), "/wallet");
  }
}

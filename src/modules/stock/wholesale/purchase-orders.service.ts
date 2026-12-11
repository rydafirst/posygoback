import { Injectable } from "@nestjs/common";

import type { AuthPrincipal, RequestMeta } from "../../../common/auth/auth-principal";
import type { SellerCountry } from "../../../common/auth/selected-country";
import { Errors } from "../../../common/http/app-exception";
import { lockRow, PrismaService } from "../../../database/prisma.service";
import type { Prisma } from "../../../generated/prisma/client";
import { AuditService } from "../../../infrastructure/audit/audit.service";
import {
  ADMIN_PURCHASE_ORDER_ACTIONS,
  canApplyPurchaseOrderAction,
  Money,
  type CreatePurchaseOrderInput,
  PURCHASE_ORDER_LIST_LIMIT,
  type PurchaseOrderAction,
  type PurchaseOrderActionInput,
  type PurchaseOrderDetailView,
  type PurchaseOrderStatus,
  type PurchaseOrderSummaryView,
  VENDOR_PURCHASE_ORDER_ACTIONS,
} from "../../../shared";
import { vendorIdOf } from "../../onboarding/scope";
import { randomCode } from "../inbound/references";
import { uniqueViolationModel } from "../scope";
import { WalletAlertsService } from "../../finance/wallets/wallet-alerts.service";
import { WarehouseAccessService } from "../warehouses/warehouse-access.service";
import { SupplyAgreementService } from "./supply-agreement.service";
import { WholesaleEmails } from "./wholesale-emails";
import { WholesaleCountriesService } from "./wholesale-countries.service";

const REFERENCE_ATTEMPTS = 3;
const RECEIVED_INBOUND_STATUSES = ["RECEIVED", "DISCREPANCY"] as const;

const DETAIL_INCLUDE = {
  vendor: { select: { businessName: true } },
  warehouse: { select: { id: true, name: true, addressLines: true, city: true, postalCode: true } },
  lines: { include: { product: { select: { code: true, name: true } } }, orderBy: { product: { name: "asc" } } },
  inbounds: { select: { id: true, status: true, lines: { select: { productId: true, acceptedQuantity: true, damagedQuantity: true } } } },
} satisfies Prisma.PurchaseOrderInclude;
type DetailRow = Prisma.PurchaseOrderGetPayload<{ include: typeof DETAIL_INCLUDE }>;

const SUMMARY_INCLUDE = { vendor: { select: { businessName: true } }, lines: { select: { quantity: true, unitCostMinor: true } } } satisfies Prisma.PurchaseOrderInclude;
type SummaryRow = Prisma.PurchaseOrderGetPayload<{ include: typeof SUMMARY_INCLUDE }>;

export interface PurchaseOrderFilter {
  status?: PurchaseOrderStatus;
  vendorId?: string;
  countryCode?: string;
}

function assertWithinOffers(input: CreatePurchaseOrderInput, offers: ReadonlyArray<{ productId: string; unitsAvailable: number; minimumOrderUnits: number | null }>): void {
  const byProduct = new Map(offers.map((offer) => [offer.productId, offer]));
  for (const line of input.lines) {
    const offer = byProduct.get(line.productId);
    if (offer && line.quantity > offer.unitsAvailable) {
      throw Errors.validation({ lines: [`The seller has ${offer.unitsAvailable} of one of these products to offer`] });
    }
    if (offer?.minimumOrderUnits && line.quantity < offer.minimumOrderUnits) {
      throw Errors.validation({ lines: [`The seller's minimum order for one of these products is ${offer.minimumOrderUnits}`] });
    }
  }
}

function purchaseOrderReference(countryCode: string): string {
  return `PO-${countryCode}-${randomCode(6)}`;
}

function toSummary(row: SummaryRow): PurchaseOrderSummaryView {
  return {
    id: row.id,
    reference: row.reference,
    vendorId: row.vendorId,
    vendorName: row.vendor.businessName,
    countryCode: row.countryCode,
    currency: row.currency,
    status: row.status,
    units: row.lines.reduce((total, line) => total + line.quantity, 0),
    totalMinor: row.lines.reduce((total, line) => total + line.quantity * line.unitCostMinor, 0),
    createdAt: row.createdAt.toISOString(),
    sentAt: row.sentAt?.toISOString() ?? null,
  };
}

function receivedByProduct(row: DetailRow): Map<string, number> {
  const received = new Map<string, number>();
  for (const inbound of row.inbounds.filter((candidate) => (RECEIVED_INBOUND_STATUSES as readonly string[]).includes(candidate.status))) {
    for (const line of inbound.lines) {
      received.set(line.productId, (received.get(line.productId) ?? 0) + line.acceptedQuantity);
    }
  }
  return received;
}

function addressLinesOf(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((line): line is string => typeof line === "string") : [];
}

function toDetail(row: DetailRow, actions: readonly PurchaseOrderAction[]): PurchaseOrderDetailView {
  const received = receivedByProduct(row);
  return {
    ...toSummary(row),
    deliverTo: row.warehouse
      ? { warehouseId: row.warehouse.id, name: row.warehouse.name, addressLines: addressLinesOf(row.warehouse.addressLines), city: row.warehouse.city, postalCode: row.warehouse.postalCode }
      : null,
    note: row.note,
    statusReason: row.statusReason,
    respondedAt: row.respondedAt?.toISOString() ?? null,
    receivedAt: row.receivedAt?.toISOString() ?? null,
    cancelledAt: row.cancelledAt?.toISOString() ?? null,
    lines: row.lines.map((line) => ({
      productId: line.productId,
      productCode: line.product.code,
      productName: line.product.name,
      quantity: line.quantity,
      unitCostMinor: line.unitCostMinor,
      lineTotalMinor: line.quantity * line.unitCostMinor,
      receivedQuantity: received.get(line.productId) ?? 0,
    })),
    inboundIds: row.inbounds.map((inbound) => inbound.id),
    actions: actions.filter((action) => canApplyPurchaseOrderAction(action, row.status)),
  };
}

@Injectable()
export class PurchaseOrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly countries: WholesaleCountriesService,
    private readonly agreements: SupplyAgreementService,
    private readonly audit: AuditService,
    private readonly owners: WalletAlertsService,
    private readonly warehouses: WarehouseAccessService,
  ) {}

  async listForAdmin(filter: PurchaseOrderFilter): Promise<PurchaseOrderSummaryView[]> {
    const rows = await this.prisma.purchaseOrder.findMany({ where: filter, include: SUMMARY_INCLUDE, orderBy: { createdAt: "desc" }, take: PURCHASE_ORDER_LIST_LIMIT });
    return rows.map(toSummary);
  }

  async listForVendor(country: SellerCountry): Promise<PurchaseOrderSummaryView[]> {
    const rows = await this.prisma.purchaseOrder.findMany({
      where: { vendorId: country.vendorId, countryCode: country.countryCode, status: { not: "DRAFT" } },
      include: SUMMARY_INCLUDE,
      orderBy: { createdAt: "desc" },
      take: PURCHASE_ORDER_LIST_LIMIT,
    });
    return rows.map(toSummary);
  }

  async detailForAdmin(id: string): Promise<PurchaseOrderDetailView> {
    const row = await this.prisma.purchaseOrder.findUnique({ where: { id }, include: DETAIL_INCLUDE });
    if (!row) {
      throw Errors.notFound();
    }
    return toDetail(row, ADMIN_PURCHASE_ORDER_ACTIONS);
  }

  async detailForVendor(principal: AuthPrincipal, id: string): Promise<PurchaseOrderDetailView> {
    const row = await this.prisma.purchaseOrder.findFirst({ where: { id, vendorId: vendorIdOf(principal), status: { not: "DRAFT" } }, include: DETAIL_INCLUDE });
    if (!row) {
      throw Errors.notFound();
    }
    return toDetail(row, VENDOR_PURCHASE_ORDER_ACTIONS);
  }

  async create(principal: AuthPrincipal, input: CreatePurchaseOrderInput, meta: RequestMeta): Promise<PurchaseOrderDetailView> {
    const wholesale = await this.countries.requireFor(input.vendorId, input.countryCode);
    const added = await this.prisma.vendorCountry.findUnique({ where: { vendorId_countryCode: { vendorId: input.vendorId, countryCode: wholesale.code } }, select: { vendorId: true } });
    if (!added) {
      throw Errors.validation({ vendorId: ["This seller hasn't added this country"] });
    }
    const productIds = input.lines.map((line) => line.productId);
    const prices = await this.prisma.productCountryPrice.findMany({ where: { vendorId: input.vendorId, countryCode: wholesale.code, productId: { in: productIds }, approvedAt: { not: null } } });
    if (prices.length !== productIds.length) {
      throw Errors.validation({ lines: ["Every product needs an approved price for this country"] });
    }
    await this.assertFirstOrderLimits(input, wholesale.settings.firstOrderMaxUnitsPerProduct);
    assertWithinOffers(input, prices);
    const hub = await this.warehouses.receivingWarehouseFor(wholesale.code, input.warehouseId);
    const cost = new Map(prices.map((price) => [price.productId, price.wholesaleMinor]));
    for (let attempt = 1; ; attempt++) {
      try {
        const id = await this.prisma.$transaction(async (tx) => {
          const created = await tx.purchaseOrder.create({
            data: {
              reference: purchaseOrderReference(wholesale.code),
              vendorId: input.vendorId,
              countryCode: wholesale.code,
              currency: wholesale.currency,
              warehouseId: hub.id,
              note: input.note ?? null,
              createdBy: principal.userId,
              lines: { create: input.lines.map((line) => ({ productId: line.productId, quantity: line.quantity, unitCostMinor: cost.get(line.productId)! })) },
            },
          });
          await this.record(tx, principal, created, "purchase_order.created", meta, { lines: input.lines });
          return created.id;
        });
        return this.detailForAdmin(id);
      } catch (error) {
        if (uniqueViolationModel(error) === null || attempt >= REFERENCE_ATTEMPTS) {
          throw error;
        }
      }
    }
  }

  async applyAsAdmin(principal: AuthPrincipal, id: string, input: PurchaseOrderActionInput, meta: RequestMeta): Promise<PurchaseOrderDetailView> {
    if (!ADMIN_PURCHASE_ORDER_ACTIONS.includes(input.action)) {
      throw Errors.notFound();
    }
    await this.transition(principal, id, null, input, meta);
    const detail = await this.detailForAdmin(id);
    if (input.action === "SEND") {
      const total = Money.of(detail.totalMinor, detail.currency).format("en-GB");
      await this.owners.notifyOwner(detail.vendorId, (to, webUrl) => WholesaleEmails.purchaseOrderSent(to, detail.reference, total, webUrl), `/purchase-orders/${detail.id}`).catch(() => undefined);
    }
    return detail;
  }

  async applyAsVendor(principal: AuthPrincipal, id: string, input: PurchaseOrderActionInput, meta: RequestMeta): Promise<PurchaseOrderDetailView> {
    if (!VENDOR_PURCHASE_ORDER_ACTIONS.includes(input.action)) {
      throw Errors.notFound();
    }
    await this.transition(principal, id, vendorIdOf(principal), input, meta);
    return this.detailForVendor(principal, id);
  }

  async markReceivedIfComplete(tx: Prisma.TransactionClient, purchaseOrderId: string): Promise<void> {
    const row = await tx.purchaseOrder.findUnique({ where: { id: purchaseOrderId }, include: DETAIL_INCLUDE });
    if (!row || row.status !== "ACCEPTED") {
      return;
    }
    const arrived = new Map<string, number>();
    for (const inbound of row.inbounds.filter((candidate) => (RECEIVED_INBOUND_STATUSES as readonly string[]).includes(candidate.status))) {
      for (const line of inbound.lines) {
        arrived.set(line.productId, (arrived.get(line.productId) ?? 0) + line.acceptedQuantity + line.damagedQuantity);
      }
    }
    if (row.lines.every((line) => (arrived.get(line.productId) ?? 0) >= line.quantity)) {
      await tx.purchaseOrder.update({ where: { id: row.id }, data: { status: "RECEIVED", receivedAt: new Date() } });
    }
  }

  private async transition(principal: AuthPrincipal, id: string, vendorId: string | null, input: PurchaseOrderActionInput, meta: RequestMeta): Promise<void> {
    const needsReason = input.action === "REJECT" || input.action === "CANCEL";
    if (needsReason && !input.reason) {
      throw Errors.validation({ reason: ["Give a reason of at least 10 characters"] });
    }
    await this.prisma.$transaction(async (tx) => {
      const locked = await lockRow(tx, "purchaseOrders", id);
      const existing = locked ? await tx.purchaseOrder.findUnique({ where: { id } }) : null;
      if (!existing || (vendorId && existing.vendorId !== vendorId) || (vendorId && existing.status === "DRAFT")) {
        throw Errors.notFound();
      }
      if (!canApplyPurchaseOrderAction(input.action, existing.status)) {
        throw Errors.invalidTransition(`A ${existing.status.toLowerCase()} purchase order can't be changed that way.`);
      }
      if (input.action === "ACCEPT") {
        await this.agreements.assertAccepted(existing.vendorId, existing.countryCode, tx);
        await this.commitOfferedStock(tx, id, existing.countryCode);
      }
      if (input.action === "CANCEL" && (await tx.inboundShipment.count({ where: { purchaseOrderId: id, status: { notIn: ["CANCELLED", "DRAFT"] } } })) > 0) {
        throw Errors.invalidTransition("Stock is already on its way for this purchase order. Cancel the shipment first.");
      }
      const updated = await tx.purchaseOrder.update({ where: { id }, data: this.changesFor(principal, input) });
      await this.record(tx, principal, updated, `purchase_order.${input.action.toLowerCase()}`, meta, { from: existing.status, to: updated.status, reason: input.reason });
    });
  }

  private async commitOfferedStock(tx: Prisma.TransactionClient, purchaseOrderId: string, countryCode: string): Promise<void> {
    const lines = await tx.purchaseOrderLine.findMany({ where: { purchaseOrderId }, select: { productId: true, quantity: true } });
    for (const line of lines) {
      const offer = await tx.productCountryPrice.findUnique({ where: { productId_countryCode: { productId: line.productId, countryCode } }, select: { unitsAvailable: true } });
      if (offer) {
        await tx.productCountryPrice.update({
          where: { productId_countryCode: { productId: line.productId, countryCode } },
          data: { unitsAvailable: Math.max(0, offer.unitsAvailable - line.quantity) },
        });
      }
    }
  }

  private changesFor(principal: AuthPrincipal, input: PurchaseOrderActionInput): Prisma.PurchaseOrderUncheckedUpdateInput {
    const now = new Date();
    switch (input.action) {
      case "SEND":
        return { status: "SENT", sentAt: now };
      case "ACCEPT":
        return { status: "ACCEPTED", respondedAt: now, respondedBy: principal.userId };
      case "REJECT":
        return { status: "REJECTED", respondedAt: now, respondedBy: principal.userId, statusReason: input.reason ?? null };
      case "CANCEL":
        return { status: "CANCELLED", cancelledAt: now, statusReason: input.reason ?? null };
    }
  }

  private async assertFirstOrderLimits(input: CreatePurchaseOrderInput, limit: number): Promise<void> {
    const ordered = await this.prisma.purchaseOrderLine.findMany({
      where: { productId: { in: input.lines.map((line) => line.productId) }, purchaseOrder: { status: "RECEIVED" } },
      select: { productId: true },
      distinct: ["productId"],
    });
    const proven = new Set(ordered.map((line) => line.productId));
    const tooMany = input.lines.filter((line) => !proven.has(line.productId) && line.quantity > limit);
    if (tooMany.length > 0) {
      throw Errors.validation({ lines: [`First orders are limited to ${limit} units per product until it has sold through once`] });
    }
  }

  private record(tx: Prisma.TransactionClient, principal: AuthPrincipal, row: { id: string; vendorId: string; countryCode: string }, action: string, meta: RequestMeta, after: unknown): Promise<void> {
    return this.audit.record(
      { actor: { userId: principal.userId, role: principal.role }, action, resourceType: "purchase_order", resourceId: row.id, vendorId: row.vendorId, countryCode: row.countryCode, after, meta },
      tx,
    );
  }
}

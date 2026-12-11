import { Injectable } from "@nestjs/common";

import { Errors } from "../../../common/http/app-exception";
import type { DatabaseClient } from "../../../database/prisma.service";
import type { InboundInput } from "../../../shared";
import { WholesaleCountriesService } from "./wholesale-countries.service";

const DAY_MS = 86_400_000;

export interface WholesaleLotTerms {
  owner: "POSYGO";
  settleBy: Date;
}

@Injectable()
export class WholesaleInboundService {
  constructor(private readonly countries: WholesaleCountriesService) {}

  async purchaseOrderFor(client: DatabaseClient, vendorId: string, countryCode: string, input: InboundInput, excludeInboundId: string | null, warehouseId: string): Promise<string | null> {
    const wholesale = await this.countries.isWholesaleFor(vendorId, countryCode, client);
    if (!wholesale) {
      if (input.purchaseOrderId) {
        throw Errors.validation({ purchaseOrderId: ["Purchase orders only apply where Posygo buys your stock"] });
      }
      return null;
    }
    if (!input.purchaseOrderId) {
      throw Errors.validation({ purchaseOrderId: ["Choose the purchase order this shipment is for"] });
    }
    const order = await client.purchaseOrder.findFirst({
      where: { id: input.purchaseOrderId, vendorId, countryCode, status: "ACCEPTED" },
      include: { lines: true, warehouse: { select: { name: true } } },
    });
    if (!order) {
      throw Errors.validation({ purchaseOrderId: ["Choose an accepted purchase order for this country"] });
    }
    if (order.warehouseId && order.warehouseId !== warehouseId) {
      throw Errors.validation({ warehouseId: [`Send this stock to ${order.warehouse?.name ?? "the hub"}, the hub on the purchase order`] });
    }
    const declaredElsewhere = await client.inboundLine.groupBy({
      by: ["productId"],
      where: { inbound: { purchaseOrderId: order.id, status: { not: "CANCELLED" }, ...(excludeInboundId ? { id: { not: excludeInboundId } } : {}) } },
      _sum: { declaredQuantity: true },
    });
    const alreadyDeclared = new Map(declaredElsewhere.map((row) => [row.productId, row._sum.declaredQuantity ?? 0]));
    const ordered = new Map(order.lines.map((line) => [line.productId, line.quantity]));
    for (const line of input.lines) {
      const remaining = (ordered.get(line.productId) ?? 0) - (alreadyDeclared.get(line.productId) ?? 0);
      if (!ordered.has(line.productId)) {
        throw Errors.validation({ lines: ["Only send products listed on the purchase order"] });
      }
      if (line.quantity > remaining) {
        throw Errors.validation({ lines: [`You can send up to ${Math.max(remaining, 0)} more of one of these products on this purchase order`] });
      }
    }
    return order.id;
  }

  async assertStillOpen(client: DatabaseClient, purchaseOrderId: string | null, vendorId: string, countryCode: string): Promise<void> {
    if (!purchaseOrderId) {
      if (await this.countries.isWholesaleFor(vendorId, countryCode, client)) {
        throw Errors.invalidTransition("Link this shipment to an accepted purchase order before sending it.");
      }
      return;
    }
    const open = await client.purchaseOrder.count({ where: { id: purchaseOrderId, status: "ACCEPTED" } });
    if (open === 0) {
      throw Errors.invalidTransition("The purchase order for this shipment is no longer open.");
    }
  }

  async lotTerms(client: DatabaseClient, vendorId: string, countryCode: string, receivedAt: Date): Promise<WholesaleLotTerms | null> {
    const wholesale = await this.countries.findFor(vendorId, countryCode, client);
    return wholesale ? { owner: "POSYGO", settleBy: new Date(receivedAt.getTime() + wholesale.settings.settlementDays * DAY_MS) } : null;
  }
}

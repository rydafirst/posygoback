import { Injectable } from "@nestjs/common";

import type { DatabaseClient } from "../../../database/prisma.service";
import { MINIMUM_RETURN_WINDOW_DAYS, storefrontRates } from "../../../shared";
import { FeeSchedulesService } from "../../finance/fees/fee-schedules.service";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const TRANSIT_ALLOWANCE_DAYS = 7;

export interface HoldWindow {
  payoutReleaseAt: Date;
  returnsUntil: Date | null;
}

interface HeldOrder {
  id: string;
  vendorId: string;
  countryCode: string;
  sellerOfRecord?: string;
}

@Injectable()
export class HoldWindowService {
  constructor(private readonly fees: FeeSchedulesService) {}

  async from(client: DatabaseClient, order: HeldOrder, shippedAt: Date): Promise<HoldWindow> {
    const rates = storefrontRates((await this.fees.active(order.countryCode, client)).schedule);
    const returnsMs = (await this.returnDays(client, order)) * DAY_MS;
    return { payoutReleaseAt: new Date(shippedAt.getTime() + Math.max(returnsMs, rates.minimumHoldHours * HOUR_MS)), returnsUntil: returnsMs > 0 ? new Date(shippedAt.getTime() + returnsMs) : null };
  }

  private async returnDays(client: DatabaseClient, order: HeldOrder): Promise<number> {
    if (order.sellerOfRecord === "POSYGO") {
      return (await this.longestProductWindow(client, order)) + TRANSIT_ALLOWANCE_DAYS;
    }
    const store = await client.storefront.findUniqueOrThrow({ where: { vendorId: order.vendorId }, select: { returnsAllowed: true, returnWindowDays: true } });
    return store.returnsAllowed ? store.returnWindowDays : 0;
  }

  private async longestProductWindow(client: DatabaseClient, order: HeldOrder): Promise<number> {
    const lines = await client.storefrontOrderLine.findMany({ where: { storefrontOrderId: order.id }, select: { productId: true } });
    const terms = await client.productCountryPrice.findMany({ where: { countryCode: order.countryCode, productId: { in: lines.map((line) => line.productId) } }, select: { returnWindowDays: true } });
    return Math.max(MINIMUM_RETURN_WINDOW_DAYS, ...terms.map((term) => term.returnWindowDays));
  }
}

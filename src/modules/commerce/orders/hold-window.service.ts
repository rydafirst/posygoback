import { Injectable } from "@nestjs/common";

import type { DatabaseClient } from "../../../database/prisma.service";
import { storefrontRates } from "../../../shared";
import { FeeSchedulesService } from "../../finance/fees/fee-schedules.service";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const CONSUMER_CANCELLATION_DAYS = 14;

export interface HoldWindow {
  payoutReleaseAt: Date;
  returnsUntil: Date | null;
}

@Injectable()
export class HoldWindowService {
  constructor(private readonly fees: FeeSchedulesService) {}

  async from(client: DatabaseClient, order: { vendorId: string; countryCode: string; sellerOfRecord?: string }, shippedAt: Date): Promise<HoldWindow> {
    const store = await client.storefront.findUniqueOrThrow({ where: { vendorId: order.vendorId } });
    const rates = storefrontRates((await this.fees.active(order.countryCode, client)).schedule);
    const returnDays = order.sellerOfRecord === "POSYGO" ? Math.max(store.returnsAllowed ? store.returnWindowDays : 0, CONSUMER_CANCELLATION_DAYS) : store.returnsAllowed ? store.returnWindowDays : 0;
    const returnsMs = returnDays * DAY_MS;
    return { payoutReleaseAt: new Date(shippedAt.getTime() + Math.max(returnsMs, rates.minimumHoldHours * HOUR_MS)), returnsUntil: returnsMs > 0 ? new Date(shippedAt.getTime() + returnsMs) : null };
  }
}

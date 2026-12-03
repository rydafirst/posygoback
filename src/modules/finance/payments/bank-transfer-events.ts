import { Injectable, Logger } from "@nestjs/common";

import type { FlutterwavePayouts } from "./flutterwave/flutterwave-payouts";

export interface BankTransferUpdate {
  accountKey: string;
  transferId: string;
  payouts: FlutterwavePayouts;
}

type Listener = (update: BankTransferUpdate) => Promise<void>;

@Injectable()
export class BankTransferEvents {
  private readonly logger = new Logger(BankTransferEvents.name);
  private readonly listeners: Listener[] = [];

  subscribe(listener: Listener): void {
    this.listeners.push(listener);
  }

  async publish(update: BankTransferUpdate): Promise<void> {
    for (const listener of this.listeners) {
      await listener(update).catch((error: unknown) => this.logger.error(`Bank transfer update failed: ${String(error)}`));
    }
  }
}

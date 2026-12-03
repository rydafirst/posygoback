import { Inject, Injectable } from "@nestjs/common";

import { Errors } from "../../../common/http/app-exception";
import { APP_CONFIG } from "../../../config/config.module";
import type { AppConfig, PaymentAccount } from "../../../config/config.schema";
import type { PaymentProcessor } from "./payment-processor.port";
import { FlutterwavePayouts } from "./flutterwave/flutterwave-payouts";
import { FlutterwaveProcessor } from "./flutterwave/flutterwave.processor";
import { SandboxProcessor } from "./sandbox.processor";
import { StripeProcessor } from "./stripe.processor";

export interface ResolvedAccount {
  countryCode: string;
  accountKey: string;
  account: PaymentAccount;
  processor: PaymentProcessor;
}

@Injectable()
export class PaymentAccountsService {
  private readonly processors = new Map<string, PaymentProcessor>();
  private readonly payouts = new Map<string, FlutterwavePayouts>();

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  forCountry(countryCode: string): ResolvedAccount {
    const account = this.config.PAYMENT_ACCOUNTS[countryCode];
    if (!account) {
      throw Errors.invalidTransition("Top-ups aren't available in your market yet.");
    }
    return { countryCode, accountKey: countryCode, account, processor: this.processorFor(countryCode, account) };
  }

  find(countryCode: string): ResolvedAccount | null {
    return this.config.PAYMENT_ACCOUNTS[countryCode] ? this.forCountry(countryCode) : null;
  }

  forSeller(countryCode: string): ResolvedAccount {
    const accountKey = this.config.PAYMENT_ACCOUNTS[countryCode] ? countryCode : this.config.PLATFORM_PAYMENT_ACCOUNT;
    return { ...this.forCountry(accountKey), countryCode };
  }

  platform(): ResolvedAccount {
    return this.forCountry(this.config.PLATFORM_PAYMENT_ACCOUNT);
  }

  bankPayouts(countryCode: string): FlutterwavePayouts | null {
    const account = this.config.PAYMENT_ACCOUNTS[countryCode];
    if (account?.processor !== "FLUTTERWAVE") {
      return null;
    }
    const existing = this.payouts.get(countryCode) ?? new FlutterwavePayouts(account.secretKey);
    this.payouts.set(countryCode, existing);
    return existing;
  }

  register(countryCode: string, processor: PaymentProcessor): void {
    this.processors.set(countryCode, processor);
  }

  private processorFor(countryCode: string, account: PaymentAccount): PaymentProcessor {
    const existing = this.processors.get(countryCode);
    if (existing) {
      return existing;
    }
    const created = this.create(account);
    this.processors.set(countryCode, created);
    return created;
  }

  private create(account: PaymentAccount): PaymentProcessor {
    switch (account.processor) {
      case "STRIPE":
        return new StripeProcessor(account.secretKey, account.webhookSecret);
      case "FLUTTERWAVE":
        return new FlutterwaveProcessor(account.secretKey, account.webhookHash, `${this.config.API_PUBLIC_URL.replace(/\/$/, "")}/v1/webhooks/flutterwave/return`);
      case "SANDBOX":
        return new SandboxProcessor(new URL(this.config.WEB_PUBLIC_URL).origin);
    }
  }
}

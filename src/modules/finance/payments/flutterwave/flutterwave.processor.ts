import { randomBytes } from "node:crypto";

import type { ActivationCheckoutRequest, CheckoutRequest, CheckoutSession, OrderCheckoutRequest, OrderKind, PaymentEvent, PaymentProcessor, RefundRequest } from "../payment-processor.port";
import { WebhookSignatureError } from "../payment-processor.port";
import { FlutterwaveClient } from "./flutterwave.client";
import { toMajor, toMinor } from "./flutterwave-money";
import { isGenuineFlutterwaveWebhook } from "./flutterwave-webhook";

const CHECKOUT_WINDOW_MINUTES = 60;
const TOP_UP = "top-up";
const ORDER_TAGS: Readonly<Record<OrderKind, string>> = { STORE: "store", SHOPPING: "shopping", ACTIVATION: "activation" };

type ParsedEvent = PaymentEvent & { type: string; payload: unknown };

interface ChargeData {
  id?: number;
  tx_ref?: string;
  status?: string;
  amount?: number;
  currency?: string;
}

interface Hosted {
  reference: string;
  currency: string;
  amountMinor: number;
  title: string;
  description: string;
  customerEmail: string;
  successUrl: string;
  cancelUrl: string;
  minutes: number;
}

function reference(tag: string, id: string): string {
  return `${tag}.${id}.${randomBytes(4).toString("hex")}`;
}

function parseReference(txRef: string): { tag: string; id: string } | null {
  const [tag, id] = txRef.split(".");
  return tag && id ? { tag, id } : null;
}

function orderKindOf(tag: string): OrderKind | null {
  const match = Object.entries(ORDER_TAGS).find(([, value]) => value === tag);
  return match ? (match[0] as OrderKind) : null;
}

export class FlutterwaveProcessor implements PaymentProcessor {
  readonly name = "FLUTTERWAVE";
  private readonly client: FlutterwaveClient;

  constructor(
    secretKey: string,
    private readonly webhookHash: string,
    private readonly returnUrl: string,
  ) {
    this.client = new FlutterwaveClient(secretKey);
  }

  createCheckout(request: CheckoutRequest): Promise<CheckoutSession> {
    return this.hosted({
      reference: reference(TOP_UP, request.topUpId),
      currency: request.currency,
      amountMinor: request.grossMinor,
      title: request.description,
      description: request.description,
      customerEmail: request.customerEmail,
      successUrl: request.successUrl,
      cancelUrl: request.cancelUrl,
      minutes: CHECKOUT_WINDOW_MINUTES,
    });
  }

  createOrderCheckout(request: OrderCheckoutRequest): Promise<CheckoutSession> {
    const minutes = Math.max(1, Math.floor((request.expiresAt.getTime() - Date.now()) / 60_000));
    return this.hosted({
      reference: reference(ORDER_TAGS[request.kind], request.orderId),
      currency: request.currency,
      amountMinor: request.totalMinor,
      title: `${request.storeName} · order ${request.reference}`,
      description: `${request.itemCount} ${request.itemCount === 1 ? "item" : "items"} with delivery`,
      customerEmail: request.customerEmail,
      successUrl: request.successUrl,
      cancelUrl: request.cancelUrl,
      minutes,
    });
  }

  createActivationCheckout(request: ActivationCheckoutRequest): Promise<CheckoutSession> {
    return this.hosted({
      reference: reference(ORDER_TAGS.ACTIVATION, request.paymentId),
      currency: request.currency,
      amountMinor: request.amountMinor,
      title: request.description,
      description: request.description,
      customerEmail: request.customerEmail,
      successUrl: request.successUrl,
      cancelUrl: request.cancelUrl,
      minutes: CHECKOUT_WINDOW_MINUTES,
    });
  }

  async refund(request: RefundRequest): Promise<string> {
    const currency = await this.currencyOf(request.paymentId);
    const refund = (await this.client.post(`/transactions/${encodeURIComponent(request.paymentId)}/refund`, { amount: toMajor(request.amountMinor, currency) }, request.idempotencyKey)) as {
      id?: number;
    };
    if (!refund.id) {
      throw new Error("Flutterwave did not return a refund");
    }
    return String(refund.id);
  }

  async confirm(event: PaymentEvent): Promise<void> {
    if (event.kind !== "TOP_UP_PAID" && event.kind !== "ORDER_PAID") {
      return;
    }
    const transaction = (await this.client.get(`/transactions/${encodeURIComponent(event.paymentId)}/verify`)) as ChargeData;
    const currency = (transaction.currency ?? "").toUpperCase();
    const matches =
      transaction.status === "successful" && transaction.tx_ref === event.providerReference && currency === event.currency && toMinor(transaction.amount ?? 0, currency) === event.amountMinor;
    if (!matches) {
      throw new WebhookSignatureError();
    }
  }

  transferId(payload: unknown): string | null {
    const event = payload as { event?: string; data?: { id?: number } };
    return event.event === "transfer.completed" && event.data?.id ? String(event.data.id) : null;
  }

  parseWebhook(rawBody: Buffer, headers: Record<string, string | string[] | undefined>): ParsedEvent {
    if (!isGenuineFlutterwaveWebhook(rawBody, headers, this.webhookHash)) {
      throw new WebhookSignatureError();
    }
    const payload = JSON.parse(rawBody.toString("utf8")) as { event?: string; data?: ChargeData };
    const type = payload.event ?? "unknown";
    const data = payload.data ?? {};
    const eventId = `${type}:${data.id ?? data.tx_ref ?? "unknown"}:${data.status ?? ""}`;
    return { ...this.normalise(type, eventId, data), type, payload };
  }

  private async hosted(request: Hosted): Promise<CheckoutSession> {
    const back = new URL(this.returnUrl);
    back.searchParams.set("next", request.successUrl);
    back.searchParams.set("back", request.cancelUrl);
    const data = (await this.client.post(
      "/payments",
      {
        tx_ref: request.reference,
        amount: toMajor(request.amountMinor, request.currency),
        currency: request.currency,
        redirect_url: back.toString(),
        customer: { email: request.customerEmail },
        customizations: { title: request.title, description: request.description },
        session_duration: request.minutes,
      },
      request.reference,
    )) as { link?: string };
    if (!data.link) {
      throw new Error("Flutterwave did not return a checkout link");
    }
    return { providerReference: request.reference, redirectUrl: data.link };
  }

  private async currencyOf(transactionId: string): Promise<string> {
    const transaction = (await this.client.get(`/transactions/${encodeURIComponent(transactionId)}/verify`)) as { currency?: string };
    if (!transaction.currency) {
      throw new Error("Flutterwave did not return the payment's currency");
    }
    return transaction.currency;
  }

  private normalise(type: string, eventId: string, data: ChargeData): PaymentEvent {
    const parsed = type === "charge.completed" && data.status === "successful" && data.tx_ref ? parseReference(data.tx_ref) : null;
    const currency = (data.currency ?? "").toUpperCase();
    if (!parsed || !data.tx_ref || !currency) {
      return { kind: "IGNORED", eventId, type };
    }
    const amountMinor = toMinor(data.amount ?? 0, currency);
    const paymentId = String(data.id ?? "");
    if (parsed.tag === TOP_UP) {
      return { kind: "TOP_UP_PAID", eventId, topUpId: parsed.id, providerReference: data.tx_ref, paymentId, amountMinor, currency };
    }
    const orderKind = orderKindOf(parsed.tag);
    return orderKind ? { kind: "ORDER_PAID", orderKind, eventId, orderId: parsed.id, providerReference: data.tx_ref, paymentId, amountMinor, currency } : { kind: "IGNORED", eventId, type };
  }
}

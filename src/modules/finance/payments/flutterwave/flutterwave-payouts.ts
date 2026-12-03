import { FlutterwaveClient, isLiveKey } from "./flutterwave.client";
import { toMajor, toMinor } from "./flutterwave-money";

export interface PayoutBank {
  code: string;
  name: string;
}

export interface BankTransferRequest {
  bankCode: string;
  accountNumber: string;
  accountName: string;
  amountMinor: number;
  currency: string;
  debitCurrency?: string;
  reference: string;
  narration: string;
}

export interface ConversionQuote {
  destinationMinor: number;
  sourceMinor: number;
}

export type BankTransferStatus = "PENDING" | "SUCCESSFUL" | "FAILED";

const NAME_CHECK_COUNTRIES = new Set(["NG"]);

function statusOf(value: string | undefined): BankTransferStatus {
  if (value === "SUCCESSFUL") {
    return "SUCCESSFUL";
  }
  return value === "FAILED" ? "FAILED" : "PENDING";
}

export class FlutterwavePayouts {
  readonly provider = "FLUTTERWAVE";
  readonly mode: "TEST" | "LIVE";
  private readonly client: FlutterwaveClient;

  constructor(secretKey: string) {
    this.client = new FlutterwaveClient(secretKey);
    this.mode = isLiveKey(secretKey) ? "LIVE" : "TEST";
  }

  async banks(countryCode: string): Promise<PayoutBank[]> {
    const rows = (await this.client.get(`/banks/${encodeURIComponent(countryCode)}`)) as Array<{ code?: string; name?: string }>;
    return rows
      .filter((row): row is { code: string; name: string } => Boolean(row.code && row.name))
      .map((row) => ({ code: row.code, name: row.name.trim() }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  async accountName(countryCode: string, bankCode: string, accountNumber: string): Promise<string | null> {
    if (!NAME_CHECK_COUNTRIES.has(countryCode)) {
      return null;
    }
    const data = (await this.client.post("/accounts/resolve", { account_number: accountNumber, account_bank: bankCode })) as { account_name?: string };
    return data.account_name?.trim() || null;
  }

  async quote(sourceCurrency: string, sourceMinor: number, destinationCurrency: string): Promise<ConversionQuote> {
    const budget = toMajor(sourceMinor, sourceCurrency);
    const probe = await this.rate(sourceCurrency, destinationCurrency, 1000);
    let destination = Math.floor((budget / probe.sourceAmount) * 1000);
    for (let attempt = 0; attempt < 3 && destination > 0; attempt += 1) {
      const priced = await this.rate(sourceCurrency, destinationCurrency, destination);
      if (priced.sourceAmount <= budget) {
        return { destinationMinor: toMinor(destination, destinationCurrency), sourceMinor: toMinor(priced.sourceAmount, sourceCurrency) };
      }
      destination = Math.floor(destination * (budget / priced.sourceAmount));
    }
    throw new Error("Flutterwave's rate kept moving, so the conversion couldn't be priced");
  }

  async transfer(request: BankTransferRequest): Promise<string> {
    const data = (await this.client.post(
      "/transfers",
      {
        account_bank: request.bankCode,
        account_number: request.accountNumber,
        beneficiary_name: request.accountName,
        amount: toMajor(request.amountMinor, request.currency),
        currency: request.currency,
        debit_currency: request.debitCurrency ?? request.currency,
        reference: request.reference,
        narration: request.narration,
      },
      request.reference,
    )) as { id?: number };
    if (!data.id) {
      throw new Error("Flutterwave did not return a transfer");
    }
    return String(data.id);
  }

  private async rate(sourceCurrency: string, destinationCurrency: string, destinationAmount: number): Promise<{ sourceAmount: number }> {
    const query = new URLSearchParams({ amount: String(destinationAmount), source_currency: sourceCurrency, destination_currency: destinationCurrency });
    const data = (await this.client.get(`/transfers/rates?${query.toString()}`)) as { source?: { amount?: number } };
    const sourceAmount = Number(data.source?.amount);
    if (!Number.isFinite(sourceAmount) || sourceAmount <= 0) {
      throw new Error("Flutterwave did not return a rate");
    }
    return { sourceAmount };
  }

  async status(transferId: string): Promise<{ reference: string; status: BankTransferStatus }> {
    const data = (await this.client.get(`/transfers/${encodeURIComponent(transferId)}`)) as { reference?: string; status?: string };
    return { reference: data.reference ?? "", status: statusOf(data.status) };
  }
}

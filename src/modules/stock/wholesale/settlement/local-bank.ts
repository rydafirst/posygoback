import type { VendorPayoutAccount } from "../../../../generated/prisma/client";

type LocalBankAccount = Pick<VendorPayoutAccount, "provider" | "status" | "bankSummary" | "detailsChangedAt"> | null;

export const LOCAL_BANK_WAIT_MS = 72 * 60 * 60 * 1000;
export const LOCAL_BANK_PROVIDER = "FLUTTERWAVE";

export function localBankBlocker(account: LocalBankAccount, now: Date): string | null {
  if (account?.provider !== LOCAL_BANK_PROVIDER || account.status !== "ACTIVE") {
    return "The supplier hasn't added a local bank account yet.";
  }
  const opensAt = account.detailsChangedAt ? new Date(account.detailsChangedAt.getTime() + LOCAL_BANK_WAIT_MS) : null;
  return opensAt && opensAt > now ? `The bank details changed recently. Payment opens on ${opensAt.toISOString().slice(0, 10)}.` : null;
}

export function localBankSummary(account: LocalBankAccount): string | null {
  return account?.provider === LOCAL_BANK_PROVIDER ? account.bankSummary : null;
}

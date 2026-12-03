import { z } from "zod";

export const PAYOUT_RAILS = ["STRIPE", "BANK"] as const;
export type PayoutRail = (typeof PAYOUT_RAILS)[number];

export const payoutBankAccountSchema = z.object({
  bankCode: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9]{2,20}$/, "Choose your bank"),
  accountNumber: z
    .string()
    .trim()
    .regex(/^[0-9]{6,20}$/, "Use the account number, digits only"),
  accountName: z.string().trim().max(120).optional(),
});
export type PayoutBankAccountInput = z.infer<typeof payoutBankAccountSchema>;

export interface PayoutBankView {
  code: string;
  name: string;
}

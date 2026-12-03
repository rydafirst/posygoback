import { z } from "zod";

import type { StorefrontTone } from "./storefront.schema";
import type { SellerView } from "./storefront.views";

export const PUBLISHABLE_KEY_HEADER = "X-Posygo-Key";
export const PUBLISHABLE_KEY_LIMITS = { maxActivePerVendor: 5, maxOrigins: 5 } as const;

export function normaliseOrigin(value: string): string | null {
  try {
    const url = new URL(value.trim());
    const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    if (url.protocol !== "https:" && !(local && url.protocol === "http:")) {
      return null;
    }
    return url.origin;
  } catch {
    return null;
  }
}

export const createPublishableKeySchema = z.object({
  name: z.string().trim().min(2).max(60),
  allowedOrigins: z
    .array(z.string().trim().max(200))
    .min(1, "Add your website address")
    .max(PUBLISHABLE_KEY_LIMITS.maxOrigins)
    .transform((origins, context) => {
      const normalised = origins.map(normaliseOrigin);
      if (normalised.some((origin) => origin === null)) {
        context.addIssue({ code: "custom", message: "Use full https addresses, like https://www.yourshop.com" });
        return z.NEVER;
      }
      return [...new Set(normalised as string[])];
    }),
});
export type CreatePublishableKeyInput = z.input<typeof createPublishableKeySchema>;

export interface PublishableKeyView {
  id: string;
  name: string;
  key: string;
  allowedOrigins: string[];
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

export interface EmbedProductView {
  id: string;
  code: string;
  name: string;
  priceMinor: number;
  inStock: boolean;
}

export interface EmbedStoreView {
  storeSlug: string;
  displayName: string;
  tone: StorefrontTone;
  market: string;
  currency: string;
  locale: string;
  products: EmbedProductView[];
  seller: SellerView;
}

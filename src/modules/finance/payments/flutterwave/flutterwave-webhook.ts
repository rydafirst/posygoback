import { createHmac, timingSafeEqual } from "node:crypto";

type Headers = Record<string, string | string[] | undefined>;

function same(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

function header(headers: Headers, name: string): string | null {
  const value = headers[name];
  return typeof value === "string" && value.length > 0 ? value : null;
}

export function isGenuineFlutterwaveWebhook(rawBody: Buffer, headers: Headers, secretHash: string): boolean {
  const signature = header(headers, "flutterwave-signature");
  if (signature) {
    return same(signature, createHmac("sha256", secretHash).update(rawBody).digest("base64"));
  }
  const hash = header(headers, "verif-hash");
  return hash !== null && same(hash, secretHash);
}

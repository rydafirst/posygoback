import type { Prisma } from "../../../generated/prisma/client";

const SLUG_BASE_LENGTH = 33;

export function brandPageSlug(businessName: string, vendorId: string): string {
  const base =
    businessName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, SLUG_BASE_LENGTH)
      .replace(/-+$/, "") || "brand";
  return `${base}-${vendorId.slice(0, 6)}`;
}

export async function ensureBrandPage(tx: Prisma.TransactionClient, vendorId: string): Promise<void> {
  const vendor = await tx.vendor.findUniqueOrThrow({ where: { id: vendorId }, select: { businessName: true, storefront: { select: { vendorId: true } } } });
  if (vendor.storefront) {
    return;
  }
  await tx.storefront.create({ data: { vendorId, slug: brandPageSlug(vendor.businessName, vendorId), displayName: vendor.businessName } });
}

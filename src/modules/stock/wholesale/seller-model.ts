import type { DatabaseClient } from "../../../database/prisma.service";
import type { CommercialModel } from "../../../shared";

export async function sellerModel(client: DatabaseClient, vendorId: string, countryCode: string): Promise<CommercialModel> {
  const country = await client.country.findUnique({ where: { code: countryCode }, select: { commercialModel: true } });
  if (country?.commercialModel !== "WHOLESALE") {
    return "FULFILMENT";
  }
  return (await sellsOwnStock(client, vendorId, countryCode)) ? "FULFILMENT" : "WHOLESALE";
}

export async function sellsOwnStock(client: DatabaseClient, vendorId: string, countryCode: string): Promise<boolean> {
  const entry = await client.vendorCountry.findUnique({ where: { vendorId_countryCode: { vendorId, countryCode } }, select: { vatVerifiedAt: true } });
  return Boolean(entry?.vatVerifiedAt);
}

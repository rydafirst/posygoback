import type { DatabaseClient } from "../../../database/prisma.service";
import { type CommercialModel, effectiveSellingModel } from "../../../shared";

const OPEN_PURCHASE_ORDERS = ["DRAFT", "SENT", "ACCEPTED"] as const;
const OPEN_INBOUND = ["DRAFT", "SUBMITTED", "ARRIVED", "ON_HOLD", "DISCREPANCY", "RETURN_REQUESTED"] as const;
const HELD = [{ quantityAvailable: { gt: 0 } }, { quantityReserved: { gt: 0 } }];

export async function sellerModel(client: DatabaseClient, vendorId: string, countryCode: string): Promise<CommercialModel> {
  const entry = await client.vendorCountry.findUnique({
    where: { vendorId_countryCode: { vendorId, countryCode } },
    select: { commercialModel: true, country: { select: { commercialModel: true } } },
  });
  return entry ? effectiveSellingModel(entry.commercialModel, entry.country.commercialModel) : "FULFILMENT";
}

export async function sellsOwnStock(client: DatabaseClient, vendorId: string, countryCode: string): Promise<boolean> {
  return (await sellerModel(client, vendorId, countryCode)) === "FULFILMENT";
}

export async function wholesaleTiesBlockingSwitch(client: DatabaseClient, vendorId: string, countryCode: string): Promise<string | null> {
  const [openOrders, ownedStock] = await Promise.all([
    client.purchaseOrder.count({ where: { vendorId, countryCode, status: { in: [...OPEN_PURCHASE_ORDERS] } } }),
    client.stockLot.count({ where: { vendorId, owner: "POSYGO", settledAt: null, warehouse: { countryCode }, OR: HELD } }),
  ]);
  if (openOrders > 0 || ownedStock > 0) {
    return "Finish the open purchase orders, and wait until the stock Posygo bought has sold or been settled, before switching.";
  }
  return null;
}

export async function ownStockBlockingSwitch(client: DatabaseClient, vendorId: string, countryCode: string): Promise<string | null> {
  const [ownStock, inbound] = await Promise.all([
    client.stockLot.count({ where: { vendorId, owner: "VENDOR", warehouse: { countryCode }, OR: HELD } }),
    client.inboundShipment.count({ where: { vendorId, countryCode, purchaseOrderId: null, status: { in: [...OPEN_INBOUND] } } }),
  ]);
  if (ownStock > 0 || inbound > 0) {
    return "Their own stock is still in the hub or on the way. Ship it out or return it before switching them to wholesale.";
  }
  return null;
}

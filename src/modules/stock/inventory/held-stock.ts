import { lockRow } from "../../../database/prisma.service";
import type { PrismaClient } from "../../../generated/prisma/client";
import type { HeldStockLotView } from "../../../shared";
import { closeEmptyBoxes } from "../storage/close-empty-boxes";

const HELD = { OR: [{ quantityAvailable: { gt: 0 } }, { quantityReserved: { gt: 0 } }] };

export class ReservedStockError extends Error {
  constructor() {
    super("Some units are reserved by open orders. Ship or cancel those orders first.");
  }
}

export async function heldStock(prisma: PrismaClient, countryCode: string): Promise<HeldStockLotView[]> {
  const lots = await prisma.stockLot.findMany({
    where: { warehouse: { countryCode }, ...HELD },
    select: {
      id: true,
      code: true,
      quantityAvailable: true,
      quantityReserved: true,
      product: { select: { name: true } },
      vendor: { select: { businessName: true } },
      warehouse: { select: { name: true } },
    },
    orderBy: { code: "asc" },
  });
  return lots.map((lot) => ({
    lotId: lot.id,
    lotCode: lot.code,
    vendorName: lot.vendor.businessName,
    productName: lot.product.name,
    warehouseName: lot.warehouse.name,
    available: lot.quantityAvailable,
    reserved: lot.quantityReserved,
  }));
}

export async function writeOffHeldStock(prisma: PrismaClient, countryCode: string, reason: string, actorId: string | null): Promise<number> {
  const lots = await prisma.stockLot.findMany({ where: { warehouse: { countryCode }, ...HELD }, select: { id: true, vendorId: true, warehouseId: true, quantityReserved: true } });
  if (lots.some((lot) => lot.quantityReserved > 0)) {
    throw new ReservedStockError();
  }
  let units = 0;
  for (const lot of lots) {
    units += await prisma.$transaction(async (tx) => {
      await lockRow(tx, "stockLots", lot.id);
      const current = await tx.stockLot.findUniqueOrThrow({ where: { id: lot.id }, select: { quantityAvailable: true, quantityReserved: true, locationId: true } });
      if (current.quantityReserved > 0) {
        throw new ReservedStockError();
      }
      if (current.quantityAvailable === 0) {
        return 0;
      }
      await tx.stockLot.update({ where: { id: lot.id }, data: { quantityAvailable: 0 } });
      await tx.inventoryMovement.create({
        data: { vendorId: lot.vendorId, warehouseId: lot.warehouseId, lotId: lot.id, type: "WRITE_OFF", deltaAvailable: -current.quantityAvailable, deltaReserved: 0, reason, actorId },
      });
      await tx.custodyEvent.create({
        data: {
          vendorId: lot.vendorId,
          warehouseId: lot.warehouseId,
          lotId: lot.id,
          type: "WRITTEN_OFF",
          quantity: current.quantityAvailable,
          fromLocationId: current.locationId,
          actorId,
          evidenceFileIds: [],
        },
      });
      return current.quantityAvailable;
    });
  }
  for (const hub of new Set(lots.map((lot) => `${lot.vendorId}:${lot.warehouseId}`))) {
    const [vendorId, warehouseId] = hub.split(":") as [string, string];
    await closeEmptyBoxes(prisma, vendorId, warehouseId);
  }
  return units;
}

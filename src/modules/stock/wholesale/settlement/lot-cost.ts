import type { DatabaseClient } from "../../../../database/prisma.service";

export interface LotCost {
  unitCostMinor: number;
  currency: string;
}

export async function lotCost(client: DatabaseClient, lotId: string): Promise<LotCost | null> {
  const lot = await client.stockLot.findUnique({
    where: { id: lotId },
    select: { productId: true, inbound: { select: { purchaseOrder: { select: { currency: true, lines: { select: { productId: true, unitCostMinor: true } } } } } } },
  });
  const order = lot?.inbound.purchaseOrder;
  const line = order?.lines.find((candidate) => candidate.productId === lot!.productId);
  return order && line ? { unitCostMinor: line.unitCostMinor, currency: order.currency } : null;
}

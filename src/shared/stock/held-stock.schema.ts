import { z } from "zod";

export interface HeldStockLotView {
  lotId: string;
  lotCode: string;
  vendorName: string;
  productName: string;
  warehouseName: string;
  available: number;
  reserved: number;
}

export const writeOffHeldStockSchema = z.object({ reason: z.string().trim().min(5, "Say why the stock is being written off").max(300) });
export type WriteOffHeldStockInput = z.infer<typeof writeOffHeldStockSchema>;

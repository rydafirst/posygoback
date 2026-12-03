import type { InboundInput } from "../../../shared";
import { toDateOnly } from "../scope";

export function inboundColumns(input: InboundInput) {
  return {
    shippingMode: input.shippingMode,
    intoExistingBoxes: input.intoExistingBoxes,
    expectedArrivalDate: toDateOnly(input.expectedArrivalDate),
    carrier: input.carrier ?? null,
    trackingNumber: input.trackingNumber ?? null,
    notes: input.notes ?? null,
    declaredBoxCounts: input.boxCounts,
  };
}

export function inboundLineRows(input: InboundInput) {
  return input.lines.map((line) => ({ productId: line.productId, declaredQuantity: line.quantity }));
}

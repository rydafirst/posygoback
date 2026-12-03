import { COMPANY } from "../../../common/brand/brand";
import type { SellerOfRecord, SellerView } from "../../../shared";

export function sellerView(kind: SellerOfRecord, storeName: string): SellerView {
  return kind === "POSYGO" ? { kind, name: COMPANY.legalName, address: COMPANY.registeredOffice } : { kind, name: storeName, address: null };
}

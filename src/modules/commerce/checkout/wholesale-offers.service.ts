import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../database/prisma.service";
import type { Prisma, Product } from "../../../generated/prisma/client";
import type { ProductReturnTerms } from "../../../shared";
import { SHIPPING_WAREHOUSE } from "../storefront/shipping-warehouse";

export interface WholesaleOffer {
  product: Product;
  sellingMinor: number;
  available: number;
  returns: ProductReturnTerms;
}

@Injectable()
export class WholesaleOffersService {
  constructor(private readonly prisma: PrismaService) {}

  async offers(countryCode: string, scope: { vendorIds: readonly string[]; productIds?: readonly string[]; category?: string }): Promise<WholesaleOffer[]> {
    const where: Prisma.ProductCountryPriceWhereInput = {
      countryCode,
      vendorId: { in: [...scope.vendorIds] },
      approvedAt: { not: null },
      sellingMinor: { not: null },
      product: { status: "ACTIVE", ...(scope.category ? { category: scope.category } : {}) },
      ...(scope.productIds ? { productId: { in: [...scope.productIds] } } : {}),
    };
    const prices = await this.prisma.productCountryPrice.findMany({ where, include: { product: true }, orderBy: { product: { name: "asc" } }, take: 500 });
    const stock = await this.prisma.stockLot.groupBy({
      by: ["productId"],
      where: {
        productId: { in: prices.map((price) => price.productId) },
        owner: "POSYGO",
        OR: [{ settlement: null }, { settlement: "BOUGHT_OUT" }],
        condition: "SELLABLE",
        quantityAvailable: { gt: 0 },
        warehouse: { ...SHIPPING_WAREHOUSE, countryCode },
      },
      _sum: { quantityAvailable: true },
    });
    const available = new Map(stock.map((row) => [row.productId, row._sum.quantityAvailable ?? 0]));
    return prices.map((price) => ({
      product: price.product,
      sellingMinor: price.sellingMinor!,
      available: available.get(price.productId) ?? 0,
      returns: { windowDays: price.returnWindowDays, hygieneSealed: price.hygieneSealed },
    }));
  }
}

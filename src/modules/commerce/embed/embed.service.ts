import { Injectable } from "@nestjs/common";

import { AppException, Errors } from "../../../common/http/app-exception";
import { PrismaService } from "../../../database/prisma.service";
import type { EmbedStoreView } from "../../../shared";
import { CountriesRepository } from "../../countries/countries.repository";
import { PublicStorefrontService } from "../storefront/public-storefront.service";

@Injectable()
export class EmbedService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly published: PublicStorefrontService,
    private readonly countries: CountriesRepository,
  ) {}

  async store(vendorId: string, market: string | undefined): Promise<EmbedStoreView> {
    const storefront = await this.prisma.storefront.findFirst({ where: { vendorId }, select: { slug: true } });
    const store = storefront
      ? await this.published.store(storefront.slug, market).catch((error: unknown) => {
          if (error instanceof AppException) {
            return null;
          }
          throw error;
        })
      : null;
    if (!store) {
      throw Errors.notFound("Open your Posygo store before using the website button.");
    }
    const country = await this.countries.findByCode(store.countryCode);
    return {
      storeSlug: store.slug,
      displayName: store.displayName,
      tone: store.tone,
      market: store.countryCode,
      currency: store.currency,
      locale: country?.config.locale ?? "en-GB",
      products: store.products.map((product) => ({ id: product.id, code: product.code, name: product.name, priceMinor: product.priceMinor, inStock: product.inStock })),
      seller: store.seller,
    };
  }
}

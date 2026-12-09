import { Injectable } from "@nestjs/common";

import { Errors } from "../../../common/http/app-exception";
import { PrismaService } from "../../../database/prisma.service";
import { type CountryConfig, MINIMUM_RETURN_WINDOW_DAYS, type PublicProductView, type PublicStoreListing, type PublicStoreView, type StorefrontTone } from "../../../shared";
import { CountriesRepository } from "../../countries/countries.repository";
import { FilesService } from "../../files/files.service";
import { WholesaleCountriesService } from "../../stock/wholesale/wholesale-countries.service";
import { sellerView } from "../checkout/seller-of-record";
import { WholesaleOffersService } from "../checkout/wholesale-offers.service";
import { SHIPPING_WAREHOUSE } from "./shipping-warehouse";

const MARKETPLACE_LIMIT = 120;
const LISTING_LIMIT = 5000;

function shortestReturnWindow(products: readonly PublicProductView[]): number {
  const windows = products.map((product) => product.returns?.windowDays ?? MINIMUM_RETURN_WINDOW_DAYS);
  return windows.length > 0 ? Math.min(...windows) : MINIMUM_RETURN_WINDOW_DAYS;
}

type StoreRow = { vendorId: string; slug: string; displayName: string; tone: string; vendor: { countryCode: string; country: { currency: string } } };

@Injectable()
export class PublicStorefrontService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly files: FilesService,
    private readonly countries: CountriesRepository,
    private readonly wholesale: WholesaleCountriesService,
    private readonly offers: WholesaleOffersService,
  ) {}

  async listing(): Promise<PublicStoreListing[]> {
    const stores = await this.prisma.storefront.findMany({
      where: { status: "LIVE", vendor: { status: "ACTIVE" } },
      select: { slug: true, displayName: true, updatedAt: true, vendor: { select: { countryCode: true } } },
      orderBy: { updatedAt: "desc" },
      take: LISTING_LIMIT,
    });
    return stores.map((store) => ({ slug: store.slug, displayName: store.displayName, countryCode: store.vendor.countryCode, updatedAt: store.updatedAt.toISOString() }));
  }

  async store(slug: string, market?: string): Promise<PublicStoreView> {
    const store = await this.prisma.storefront.findFirst({
      where: { slug, vendor: { status: "ACTIVE" } },
      include: { vendor: { select: { countryCode: true, country: { select: { currency: true, config: true } } } } },
    });
    if (!store) {
      throw Errors.notFound();
    }
    const wholesaleMarket = await this.wholesaleMarketFor(store.vendorId, store.vendor.countryCode, store.status === "LIVE", market);
    if (wholesaleMarket) {
      return this.wholesaleStore(store, wholesaleMarket);
    }
    if (store.status !== "LIVE") {
      throw Errors.notFound();
    }
    const config = store.vendor.country.config as unknown as CountryConfig;
    return {
      slug: store.slug,
      displayName: store.displayName,
      about: store.about,
      tone: store.tone as StorefrontTone,
      currency: store.vendor.country.currency,
      countryCode: store.vendor.countryCode,
      pricesIncludeTax: config.tax.pricesIncludeTax,
      returnsAllowed: store.returnsAllowed,
      returnWindowDays: store.returnWindowDays,
      destinations: await this.countries.domesticDestinations(store.vendor.countryCode),
      products: await this.products([store]),
      seller: sellerView("VENDOR", store.displayName),
      brandSiteOrigins: await this.brandSiteOrigins(store.vendorId),
    };
  }

  async marketplace(countryCode: string, category?: string): Promise<PublicProductView[]> {
    if (await this.wholesale.isWholesale(countryCode)) {
      const stores = await this.prisma.storefront.findMany({ where: { vendor: { status: "ACTIVE", productPrices: { some: { countryCode, approvedAt: { not: null } } } } }, take: 200 });
      return (await this.wholesaleProducts(stores, countryCode, category)).slice(0, MARKETPLACE_LIMIT);
    }
    const stores = await this.prisma.storefront.findMany({
      where: { status: "LIVE", vendor: { status: "ACTIVE", countryCode } },
      include: { vendor: { select: { countryCode: true, country: { select: { currency: true } } } } },
      take: 200,
    });
    return (await this.products(stores, category)).slice(0, MARKETPLACE_LIMIT);
  }

  async imageUrl(productId: string): Promise<string> {
    const product = await this.prisma.product.findFirst({
      where: {
        id: productId,
        status: "ACTIVE",
        vendor: { storefront: { isNot: null } },
        OR: [{ listed: true, vendor: { storefront: { status: "LIVE" } } }, { countryPrices: { some: { approvedAt: { not: null } } } }],
      },
      select: { imageFileId: true },
    });
    if (!product?.imageFileId) {
      throw Errors.notFound();
    }
    return this.files.publicImageUrl(product.imageFileId);
  }

  private async products(stores: readonly StoreRow[], category?: string): Promise<PublicProductView[]> {
    if (stores.length === 0) {
      return [];
    }
    const byVendor = new Map(stores.map((store) => [store.vendorId, store]));
    const products = await this.prisma.product.findMany({
      where: { vendorId: { in: [...byVendor.keys()] }, listed: true, status: "ACTIVE", ...(category ? { category } : {}) },
      orderBy: [{ category: "asc" }, { name: "asc" }],
      take: 500,
    });
    const stock = await this.prisma.stockLot.groupBy({
      by: ["productId"],
      where: { productId: { in: products.map((product) => product.id) }, condition: "SELLABLE", quantityAvailable: { gt: 0 }, warehouse: SHIPPING_WAREHOUSE },
      _sum: { quantityAvailable: true },
    });
    const inStock = new Set(stock.filter((row) => (row._sum.quantityAvailable ?? 0) > 0).map((row) => row.productId));
    return products.map((product) => {
      const store = byVendor.get(product.vendorId)!;
      return {
        id: product.id,
        code: product.code,
        name: product.name,
        description: product.description,
        category: product.category,
        priceMinor: product.retailPriceMinor ?? 0,
        currency: store.vendor.country.currency,
        inStock: inStock.has(product.id),
        imageUrl: product.imageFileId ? `/v1/public/products/${product.id}/image` : null,
        store: { slug: store.slug, displayName: store.displayName, tone: store.tone as StorefrontTone },
        returns: null,
      };
    });
  }

  private async wholesaleStore(store: StoreRow & { about: string | null; returnsAllowed: boolean; returnWindowDays: number }, countryCode: string): Promise<PublicStoreView> {
    const country = await this.countries.findByCode(countryCode);
    if (!country) {
      throw Errors.notFound();
    }
    const products = await this.wholesaleProducts([store], countryCode);
    return {
      slug: store.slug,
      displayName: store.displayName,
      about: store.about,
      tone: store.tone as StorefrontTone,
      currency: country.currency,
      countryCode,
      pricesIncludeTax: country.config.tax.pricesIncludeTax,
      returnsAllowed: true,
      returnWindowDays: shortestReturnWindow(products),
      destinations: await this.countries.domesticDestinations(countryCode),
      products,
      seller: sellerView("POSYGO", store.displayName),
      brandSiteOrigins: await this.brandSiteOrigins(store.vendorId),
    };
  }

  private async wholesaleProducts(stores: readonly Pick<StoreRow, "vendorId" | "slug" | "displayName" | "tone">[], countryCode: string, category?: string): Promise<PublicProductView[]> {
    const byVendor = new Map(stores.map((store) => [store.vendorId, store]));
    const country = await this.countries.findByCode(countryCode);
    const offers = await this.offers.offers(countryCode, { vendorIds: [...byVendor.keys()], category });
    return offers.map((offer) => {
      const store = byVendor.get(offer.product.vendorId)!;
      return {
        id: offer.product.id,
        code: offer.product.code,
        name: offer.product.name,
        description: offer.product.description,
        category: offer.product.category,
        priceMinor: offer.sellingMinor,
        currency: country?.currency ?? "GBP",
        inStock: offer.available > 0,
        imageUrl: offer.product.imageFileId ? `/v1/public/products/${offer.product.id}/image` : null,
        store: { slug: store.slug, displayName: store.displayName, tone: store.tone as StorefrontTone },
        returns: offer.returns,
      };
    });
  }

  private async wholesaleMarketFor(vendorId: string, homeCountry: string, live: boolean, market?: string): Promise<string | null> {
    if (market) {
      return (await this.wholesale.find(market))?.code ?? null;
    }
    if (await this.wholesale.isWholesale(homeCountry)) {
      return homeCountry;
    }
    if (live) {
      return null;
    }
    const approved = await this.prisma.productCountryPrice.findFirst({ where: { vendorId, approvedAt: { not: null } }, select: { countryCode: true }, orderBy: { approvedAt: "desc" } });
    return approved && (await this.wholesale.isWholesale(approved.countryCode)) ? approved.countryCode : null;
  }

  private async brandSiteOrigins(vendorId: string): Promise<string[]> {
    const keys = await this.prisma.publishableKey.findMany({ where: { vendorId, revokedAt: null }, select: { allowedOrigins: true } });
    return [...new Set(keys.flatMap((key) => key.allowedOrigins))];
  }
}

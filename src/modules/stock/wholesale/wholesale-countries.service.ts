import { Injectable } from "@nestjs/common";

import { Errors } from "../../../common/http/app-exception";
import { type DatabaseClient, PrismaService } from "../../../database/prisma.service";
import { type CountryConfig, type WholesaleSettings, wholesaleSettings } from "../../../shared";

export interface WholesaleCountry {
  code: string;
  currency: string;
  settings: WholesaleSettings;
}

@Injectable()
export class WholesaleCountriesService {
  constructor(private readonly prisma: PrismaService) {}

  async find(countryCode: string, client: DatabaseClient = this.prisma): Promise<WholesaleCountry | null> {
    const country = await client.country.findUnique({ where: { code: countryCode }, select: { code: true, currency: true, commercialModel: true, config: true } });
    if (!country || country.commercialModel !== "WHOLESALE") {
      return null;
    }
    return { code: country.code, currency: country.currency, settings: wholesaleSettings(country.config as unknown as CountryConfig) };
  }

  async isWholesale(countryCode: string, client: DatabaseClient = this.prisma): Promise<boolean> {
    return (await this.find(countryCode, client)) !== null;
  }

  async require(countryCode: string, client: DatabaseClient = this.prisma): Promise<WholesaleCountry> {
    const country = await this.find(countryCode, client);
    if (!country) {
      throw Errors.invalidTransition("Posygo doesn't buy stock in this country. Use your fulfilment settings instead.");
    }
    return country;
  }
}

import { Injectable } from "@nestjs/common";

import { Errors } from "../../common/http/app-exception";
import { PrismaService } from "../../database/prisma.service";
import type { ShopifyShop } from "../../generated/prisma/client";
import { FieldEncryptionService } from "../../infrastructure/crypto/field-encryption.service";
import { ShopifyAdminClient, ShopifyApiError, type OfflineToken } from "./shopify-admin.client";

const RENEW_BEFORE_MS = 5 * 60_000;
const RECONNECT = "Open the Posygo app in Shopify again to reconnect it.";

export function tokenContext(shopDomain: string): string {
  return `shopify_shops.access_token:${shopDomain}`;
}

function refreshContext(shopDomain: string): string {
  return `shopify_shops.refresh_token:${shopDomain}`;
}

function expiryOf(seconds: number | null): Date | null {
  return seconds ? new Date(Date.now() + seconds * 1000) : null;
}

@Injectable()
export class ShopifyTokensService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly encryption: FieldEncryptionService,
    private readonly shopify: ShopifyAdminClient,
  ) {}

  stored(shopDomain: string, token: OfflineToken) {
    return {
      accessTokenEncrypted: this.encryption.encrypt(token.accessToken, tokenContext(shopDomain)),
      refreshTokenEncrypted: token.refreshToken ? this.encryption.encrypt(token.refreshToken, refreshContext(shopDomain)) : null,
      accessTokenExpiresAt: expiryOf(token.expiresIn),
      refreshTokenExpiresAt: expiryOf(token.refreshExpiresIn),
      scopes: token.scope,
    };
  }

  cleared() {
    return { accessTokenEncrypted: null, refreshTokenEncrypted: null, accessTokenExpiresAt: null, refreshTokenExpiresAt: null };
  }

  async current(shop: ShopifyShop): Promise<string> {
    if (!shop.accessTokenEncrypted) {
      throw Errors.invalidTransition(RECONNECT);
    }
    const accessToken = this.encryption.decrypt(shop.accessTokenEncrypted, tokenContext(shop.shopDomain));
    if (shop.accessTokenExpiresAt && shop.accessTokenExpiresAt.getTime() - Date.now() > RENEW_BEFORE_MS) {
      return accessToken;
    }
    const renewed = await this.renew(shop, accessToken);
    await this.prisma.shopifyShop.update({ where: { id: shop.id }, data: this.stored(shop.shopDomain, { ...renewed, scope: renewed.scope || shop.scopes }) });
    return renewed.accessToken;
  }

  private async renew(shop: ShopifyShop, accessToken: string): Promise<OfflineToken> {
    try {
      if (!shop.accessTokenExpiresAt) {
        return await this.shopify.migrateOfflineToken(shop.shopDomain, accessToken);
      }
      if (!shop.refreshTokenEncrypted) {
        throw Errors.invalidTransition(RECONNECT);
      }
      return await this.shopify.refreshOfflineToken(shop.shopDomain, this.encryption.decrypt(shop.refreshTokenEncrypted, refreshContext(shop.shopDomain)));
    } catch (error) {
      if (error instanceof ShopifyApiError && (error.unauthorised || error.status === 400)) {
        await this.prisma.shopifyShop.update({ where: { id: shop.id }, data: this.cleared() });
        throw Errors.invalidTransition(RECONNECT);
      }
      throw error;
    }
  }
}

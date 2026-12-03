import { Body, Controller, Get, Headers, Param, ParseUUIDPipe, Post, Query } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";

import type { AuthPrincipal, RequestMeta } from "../../../common/auth/auth-principal";
import { CurrentPrincipal, Meta, Public, RequirePermission } from "../../../common/auth/decorators";
import { Errors } from "../../../common/http/app-exception";
import { ZodValidationPipe } from "../../../common/http/zod-validation.pipe";
import { THROTTLE } from "../../../infrastructure/rate-limit/rate-limit.module";
import { type CreatePublishableKeyInput, createPublishableKeySchema, isoCountryCode } from "../../../shared";
import { EmbedService } from "./embed.service";
import { PublishableKeysService } from "./publishable-keys.service";

const uuid = new ParseUUIDPipe({ version: "4" });
const marketQuery = new ZodValidationPipe(isoCountryCode.optional());

@Controller({ path: "vendor/integrations/website-keys", version: "1" })
export class VendorWebsiteKeysController {
  constructor(private readonly keys: PublishableKeysService) {}

  @RequirePermission("vendor.integrations.manage")
  @Get()
  list(@CurrentPrincipal() principal: AuthPrincipal) {
    return this.keys.list(principal);
  }

  @RequirePermission("vendor.integrations.manage")
  @Post()
  create(@Body(new ZodValidationPipe(createPublishableKeySchema)) input: CreatePublishableKeyInput, @CurrentPrincipal() principal: AuthPrincipal, @Meta() meta: RequestMeta) {
    return this.keys.create(principal, input, meta);
  }

  @RequirePermission("vendor.integrations.manage")
  @Post(":id/revoke")
  revoke(@Param("id", uuid) id: string, @CurrentPrincipal() principal: AuthPrincipal, @Meta() meta: RequestMeta) {
    return this.keys.revoke(principal, id, meta);
  }
}

@Controller({ path: "embed", version: "1" })
export class EmbedController {
  constructor(
    private readonly keys: PublishableKeysService,
    private readonly embed: EmbedService,
  ) {}

  @Public()
  @Throttle(THROTTLE.publicRead)
  @Get("store")
  async store(@Headers("x-posygo-key") key: string | undefined, @Headers("origin") origin: string | undefined, @Query("market", marketQuery) market?: string) {
    const client = await this.keys.authenticate(key, origin);
    if (!client) {
      throw Errors.originRejected();
    }
    return this.embed.store(client.vendorId, market);
  }
}

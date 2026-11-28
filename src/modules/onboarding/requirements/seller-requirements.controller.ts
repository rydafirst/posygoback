import { Body, Controller, Get, Put } from "@nestjs/common";

import type { AuthPrincipal, RequestMeta } from "../../../common/auth/auth-principal";
import { CurrentPrincipal, Meta, RequirePermission } from "../../../common/auth/decorators";
import { SelectedCountry, type SellerCountry } from "../../../common/auth/selected-country";
import { ZodValidationPipe } from "../../../common/http/zod-validation.pipe";
import { type SaveSellerRequirementsInput, saveSellerRequirementsSchema } from "../../../shared";
import { SellerRequirementsService } from "./seller-requirements.service";

@Controller({ path: "vendor/requirements", version: "1" })
export class SellerRequirementsController {
  constructor(private readonly requirements: SellerRequirementsService) {}

  @RequirePermission("vendor.portal.access")
  @Get()
  view(@SelectedCountry() country: SellerCountry) {
    return this.requirements.view(country);
  }

  @RequirePermission("vendor.markets.manage")
  @Put()
  save(
    @SelectedCountry() country: SellerCountry,
    @Body(new ZodValidationPipe(saveSellerRequirementsSchema)) input: SaveSellerRequirementsInput,
    @CurrentPrincipal() principal: AuthPrincipal,
    @Meta() meta: RequestMeta,
  ) {
    return this.requirements.save(principal, country, input, meta);
  }
}

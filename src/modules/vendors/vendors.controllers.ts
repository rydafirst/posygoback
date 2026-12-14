import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from "@nestjs/common";

import type { AuthPrincipal, RequestMeta } from "../../common/auth/auth-principal";
import { CurrentPrincipal, Meta, RequirePermission } from "../../common/auth/decorators";
import { ZodValidationPipe } from "../../common/http/zod-validation.pipe";
import { type ChangeSellingModelInput, changeSellingModelSchema, type ProductDirectoryQuery, productDirectoryQuerySchema, type VendorDirectoryQuery, vendorDirectoryQuerySchema } from "../../shared";
import { ProductDirectoryService } from "./product-directory.service";
import { SellingModelsService } from "./selling-models.service";
import { VendorDirectoryService } from "./vendor-directory.service";

const uuid = new ParseUUIDPipe({ version: "4" });

@Controller({ path: "admin/vendors", version: "1" })
export class AdminVendorsController {
  constructor(
    private readonly vendors: VendorDirectoryService,
    private readonly sellingModels: SellingModelsService,
  ) {}

  @RequirePermission("vendors.read")
  @Get()
  list(@CurrentPrincipal() principal: AuthPrincipal, @Query(new ZodValidationPipe(vendorDirectoryQuerySchema)) query: VendorDirectoryQuery) {
    return this.vendors.list(principal, query);
  }

  @RequirePermission("vendors.read")
  @Get(":id")
  detail(@CurrentPrincipal() principal: AuthPrincipal, @Param("id", uuid) id: string) {
    return this.vendors.detail(principal, id);
  }

  @RequirePermission("wholesale.manage")
  @Post(":id/countries/:code/selling-model")
  changeSellingModel(
    @CurrentPrincipal() principal: AuthPrincipal,
    @Param("id", uuid) id: string,
    @Param("code") code: string,
    @Body(new ZodValidationPipe(changeSellingModelSchema)) input: ChangeSellingModelInput,
    @Meta() meta: RequestMeta,
  ) {
    return this.sellingModels.change(principal, id, code.toUpperCase(), input, meta);
  }
}

@Controller({ path: "admin/products", version: "1" })
export class AdminProductsController {
  constructor(private readonly products: ProductDirectoryService) {}

  @RequirePermission("vendors.read")
  @Get()
  list(@CurrentPrincipal() principal: AuthPrincipal, @Query(new ZodValidationPipe(productDirectoryQuerySchema)) query: ProductDirectoryQuery) {
    return this.products.list(principal, query);
  }
}

import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post } from "@nestjs/common";

import type { AuthPrincipal, RequestMeta } from "../../../common/auth/auth-principal";
import { CurrentPrincipal, Meta, RequirePermission } from "../../../common/auth/decorators";
import { ZodValidationPipe } from "../../../common/http/zod-validation.pipe";
import { isoCountryCode, type WriteOffHeldStockInput, writeOffHeldStockSchema } from "../../../shared";
import { HeldStockService } from "./held-stock.service";

const countryParam = new ZodValidationPipe(isoCountryCode);

@Controller({ path: "admin/countries/:code/held-stock", version: "1" })
export class AdminHeldStockController {
  constructor(private readonly heldStock: HeldStockService) {}

  @RequirePermission("countries.read")
  @Get()
  list(@Param("code", countryParam) code: string) {
    return this.heldStock.list(code);
  }

  @RequirePermission("countries.manage")
  @Post("write-off")
  @HttpCode(HttpStatus.OK)
  writeOff(
    @Param("code", countryParam) code: string,
    @Body(new ZodValidationPipe(writeOffHeldStockSchema)) input: WriteOffHeldStockInput,
    @CurrentPrincipal() principal: AuthPrincipal,
    @Meta() meta: RequestMeta,
  ) {
    return this.heldStock.writeOff(principal, code, input, meta);
  }
}

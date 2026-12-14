import { Module } from "@nestjs/common";

import { ProductDirectoryService } from "./product-directory.service";
import { SellingModelsService } from "./selling-models.service";
import { StockFiguresRepository } from "./stock-figures.repository";
import { VendorDirectoryService } from "./vendor-directory.service";
import { AdminProductsController, AdminVendorsController } from "./vendors.controllers";

@Module({ controllers: [AdminVendorsController, AdminProductsController], providers: [VendorDirectoryService, ProductDirectoryService, StockFiguresRepository, SellingModelsService] })
export class VendorsModule {}

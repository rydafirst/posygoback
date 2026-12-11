import { Module } from "@nestjs/common";

import { PartnerOperationsModule } from "../partners/operations/partner-operations.module";
import { FilesModule } from "../files/files.module";
import { FinanceModule } from "../finance/finance.module";
import { OnboardingModule } from "../onboarding/onboarding.module";
import { CatalogueController } from "./catalogue/catalogue.controller";
import { CatalogueService } from "./catalogue/catalogue.service";
import { VendorInboundController, WarehouseInboundController } from "./inbound/inbound.controllers";
import { InboundAlertsService } from "./inbound/inbound-alerts.service";
import { InboundChargesService } from "./inbound/inbound-charges.service";
import { InboundRepository } from "./inbound/inbound.repository";
import { ReceivingService } from "./inbound/receiving.service";
import { ReceivingHubsService } from "./inbound/receiving-hubs.service";
import { VendorInboundService } from "./inbound/vendor-inbound.service";
import { WarehouseInboundService } from "./inbound/warehouse-inbound.service";
import { VendorInventoryController, WarehouseInventoryController } from "./inventory/inventory.controllers";
import { StorageBoxesService } from "./storage/storage-boxes.service";
import { InventoryLedgerService } from "./inventory/inventory-ledger.service";
import { InventoryService } from "./inventory/inventory.service";
import { WarehouseAccessService } from "./warehouses/warehouse-access.service";
import { WarehousesController } from "./warehouses/warehouses.controller";
import { WarehousesService } from "./warehouses/warehouses.service";
import { ProductPricesService } from "./wholesale/product-prices.service";
import { PurchaseOrdersService } from "./wholesale/purchase-orders.service";
import { SupplyAgreementService } from "./wholesale/supply-agreement.service";
import { AdminWholesaleController, VendorWholesaleController } from "./wholesale/wholesale.controllers";
import { WholesaleCountriesService } from "./wholesale/wholesale-countries.service";
import { WholesaleInboundService } from "./wholesale/wholesale-inbound.service";
import { AdminSettlementController, VendorSettlementController } from "./wholesale/settlement/settlement.controllers";
import { SettlementDeadlinesService } from "./wholesale/settlement/settlement-deadlines.service";
import { SupplierLedgerService } from "./wholesale/settlement/supplier-ledger.service";
import { VatRegistrationsService } from "./wholesale/vat-registrations.service";
import { SupplierPayoutAccountsService } from "./wholesale/settlement/supplier-payout-accounts.service";
import { SupplierLocalPayoutsService } from "./wholesale/settlement/supplier-local-payouts.service";
import { SupplierStatementsService } from "./wholesale/settlement/supplier-statements.service";
import { WholesaleJobs } from "./wholesale/settlement/wholesale.jobs";

import { AdminHeldStockController } from "./inventory/held-stock.controller";
import { HeldStockService } from "./inventory/held-stock.service";
@Module({
  imports: [PartnerOperationsModule, FilesModule, OnboardingModule, FinanceModule],
  controllers: [
    AdminHeldStockController,
    WarehousesController,
    CatalogueController,
    VendorInboundController,
    WarehouseInboundController,
    VendorInventoryController,
    WarehouseInventoryController,
    VendorWholesaleController,
    AdminWholesaleController,
    VendorSettlementController,
    AdminSettlementController,
  ],
  providers: [
    HeldStockService,
    StorageBoxesService,
    WarehouseAccessService,
    WarehousesService,
    CatalogueService,
    InboundRepository,
    InboundChargesService,
    InboundAlertsService,
    VendorInboundService,
    ReceivingHubsService,
    WarehouseInboundService,
    ReceivingService,
    InventoryLedgerService,
    InventoryService,
    WholesaleCountriesService,
    WholesaleInboundService,
    SupplyAgreementService,
    ProductPricesService,
    PurchaseOrdersService,
    SupplierLedgerService,
    VatRegistrationsService,
    SupplierPayoutAccountsService,
    SupplierStatementsService,
    SupplierLocalPayoutsService,
    SettlementDeadlinesService,
    WholesaleJobs,
  ],
  exports: [InventoryLedgerService, WarehouseAccessService, WholesaleCountriesService, SupplierLedgerService],
})
export class StockModule {}

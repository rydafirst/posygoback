import { Module } from "@nestjs/common";

import { FilesModule } from "../files/files.module";
import { FinanceModule } from "../finance/finance.module";
import { AdminTaxController } from "./tax.controller";
import { TaxJobs } from "./tax.jobs";
import { TaxDocumentsService } from "./tax-documents.service";
import { TaxObligationsService } from "./tax-obligations.service";
import { TaxRemindersService } from "./tax-reminders.service";
import { TaxThresholdsService } from "./tax-thresholds.service";

@Module({ imports: [FinanceModule, FilesModule], controllers: [AdminTaxController], providers: [TaxObligationsService, TaxDocumentsService, TaxThresholdsService, TaxRemindersService, TaxJobs] })
export class TaxModule {}

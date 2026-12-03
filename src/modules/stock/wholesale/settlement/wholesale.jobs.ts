import { Inject, Injectable, Logger } from "@nestjs/common";
import { Cron } from "@nestjs/schedule";

import { APP_CONFIG } from "../../../../config/config.module";
import type { AppConfig } from "../../../../config/config.schema";
import { JobLockService } from "../../../finance/jobs/job-lock.service";
import { SettlementDeadlinesService } from "./settlement-deadlines.service";
import { SupplierStatementsService } from "./supplier-statements.service";

const LOCK_MS = 15 * 60 * 1000;

@Injectable()
export class WholesaleJobs {
  private readonly logger = new Logger(WholesaleJobs.name);

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly locks: JobLockService,
    private readonly statements: SupplierStatementsService,
    private readonly deadlines: SettlementDeadlinesService,
  ) {}

  @Cron("40 6 * * *", { timeZone: "UTC" })
  async daily(): Promise<void> {
    if (!this.config.JOBS_ENABLED) {
      return;
    }
    const summary = await this.locks.runExclusive("wholesale-settlement", LOCK_MS, async () => ({ statements: await this.statements.closeMonth(), alerts: await this.deadlines.alertDue() }));
    if (summary && (summary.statements > 0 || summary.alerts > 0)) {
      this.logger.log(`Wholesale settlement: ${JSON.stringify(summary)}`);
    }
  }
}

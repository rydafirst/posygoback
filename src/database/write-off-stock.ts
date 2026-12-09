import { loadConfig } from "../config/config.schema";
import { loadEnvironmentFile } from "../config/load-env";
import { PrismaClient } from "../generated/prisma/client";
import { heldStock, writeOffHeldStock } from "../modules/stock/inventory/held-stock";
import { createAdapter } from "./prisma.service";

function argument(argv: readonly string[], flag: string): string | undefined {
  return argv.includes(flag) ? argv[argv.indexOf(flag) + 1]?.trim() : undefined;
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const countryCode = argument(argv, "--country")?.toUpperCase();
  const reason = argument(argv, "--reason");
  if (!countryCode || !/^[A-Z]{2}$/.test(countryCode) || !reason || reason.length < 5) {
    throw new Error('Usage: npm run stock:write-off -- --country GB --reason "Test stock removed" [--apply]');
  }
  loadEnvironmentFile();
  const prisma = new PrismaClient({ adapter: createAdapter(loadConfig()) });
  try {
    const lots = await heldStock(prisma, countryCode);
    for (const lot of lots) {
      process.stdout.write(`${lot.lotCode} · ${lot.vendorName} · ${lot.productName} · ${lot.warehouseName} · available ${lot.available} · reserved ${lot.reserved}\n`);
    }
    if (!argv.includes("--apply")) {
      process.stdout.write(`${lots.length} lots would be written off. Add --apply to do it.\n`);
      return;
    }
    const units = await writeOffHeldStock(prisma, countryCode, reason, null);
    process.stdout.write(`${units} units written off and their empty boxes closed.\n`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`Write-off failed: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});

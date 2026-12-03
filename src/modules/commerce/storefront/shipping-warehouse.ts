import type { Prisma } from "../../../generated/prisma/client";

export const SHIPPING_WAREHOUSE: Prisma.WarehouseWhereInput = { active: true, OR: [{ partnerId: null }, { partner: { status: "ACTIVE" } }] };

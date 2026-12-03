import { randomBytes } from "node:crypto";

import { Inject, Injectable } from "@nestjs/common";

import type { AuthPrincipal, RequestMeta } from "../../../common/auth/auth-principal";
import { Errors } from "../../../common/http/app-exception";
import { APP_CONFIG } from "../../../config/config.module";
import type { AppConfig } from "../../../config/config.schema";
import { lockRow, PrismaService } from "../../../database/prisma.service";
import type { PublishableKey } from "../../../generated/prisma/client";
import { AuditService } from "../../../infrastructure/audit/audit.service";
import { type CreatePublishableKeyInput, createPublishableKeySchema, PUBLISHABLE_KEY_LIMITS, type PublishableKeyView } from "../../../shared";
import { vendorIdOf } from "../../onboarding/scope";
import { VendorStandingService } from "../../onboarding/vendor-standing.service";

const KEY_PATTERN = /^gfn_pk_(live|test)_([0-9a-f]{24})$/;
const LAST_USED_RESOLUTION_MS = 60_000;

export interface PublishableClient {
  vendorId: string;
}

@Injectable()
export class PublishableKeysService {
  private readonly mode: "live" | "test";

  constructor(
    private readonly prisma: PrismaService,
    private readonly standing: VendorStandingService,
    private readonly audit: AuditService,
    @Inject(APP_CONFIG) config: AppConfig,
  ) {
    this.mode = config.NODE_ENV === "production" ? "live" : "test";
  }

  async list(principal: AuthPrincipal): Promise<PublishableKeyView[]> {
    const rows = await this.prisma.publishableKey.findMany({ where: { vendorId: vendorIdOf(principal) }, orderBy: { createdAt: "desc" } });
    return rows.map((row) => this.view(row));
  }

  async create(principal: AuthPrincipal, input: CreatePublishableKeyInput, meta: RequestMeta): Promise<PublishableKeyView> {
    const vendor = await this.standing.assertCanTrade(principal);
    const parsed = createPublishableKeySchema.parse(input);
    const row = await this.prisma.$transaction(async (tx) => {
      await lockRow(tx, "vendors", vendor.vendorId);
      const active = await tx.publishableKey.count({ where: { vendorId: vendor.vendorId, revokedAt: null } });
      if (active >= PUBLISHABLE_KEY_LIMITS.maxActivePerVendor) {
        throw Errors.invalidTransition(`You can have up to ${PUBLISHABLE_KEY_LIMITS.maxActivePerVendor} active website keys. Revoke one first.`);
      }
      const created = await tx.publishableKey.create({
        data: { vendorId: vendor.vendorId, name: parsed.name, keyId: randomBytes(12).toString("hex"), allowedOrigins: parsed.allowedOrigins, createdBy: principal.userId },
      });
      await this.audit.record(
        {
          actor: { userId: principal.userId, role: principal.role },
          action: "publishable_key.created",
          resourceType: "publishable_key",
          resourceId: created.id,
          vendorId: vendor.vendorId,
          after: { name: parsed.name, allowedOrigins: parsed.allowedOrigins },
          meta,
        },
        tx,
      );
      return created;
    });
    return this.view(row);
  }

  async revoke(principal: AuthPrincipal, id: string, meta: RequestMeta): Promise<PublishableKeyView> {
    const vendorId = vendorIdOf(principal);
    const row = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.publishableKey.updateMany({ where: { id, vendorId, revokedAt: null }, data: { revokedAt: new Date() } });
      const key = await tx.publishableKey.findFirst({ where: { id, vendorId } });
      if (!key) {
        throw Errors.notFound();
      }
      if (updated.count > 0) {
        await this.audit.record({ actor: { userId: principal.userId, role: principal.role }, action: "publishable_key.revoked", resourceType: "publishable_key", resourceId: id, vendorId, meta }, tx);
      }
      return key;
    });
    return this.view(row);
  }

  async authenticate(presented: string | undefined, origin: string | undefined): Promise<PublishableClient | null> {
    const match = presented ? KEY_PATTERN.exec(presented.trim()) : null;
    if (!match || match[1] !== this.mode || !origin) {
      return null;
    }
    const key = await this.prisma.publishableKey.findUnique({ where: { keyId: match[2]! }, include: { vendor: { select: { status: true } } } });
    if (!key || key.revokedAt || key.vendor.status !== "ACTIVE" || !key.allowedOrigins.includes(origin)) {
      return null;
    }
    if (!key.lastUsedAt || Date.now() - key.lastUsedAt.getTime() > LAST_USED_RESOLUTION_MS) {
      await this.prisma.publishableKey.update({ where: { id: key.id }, data: { lastUsedAt: new Date() } });
    }
    return { vendorId: key.vendorId };
  }

  private view(row: PublishableKey): PublishableKeyView {
    return {
      id: row.id,
      name: row.name,
      key: `gfn_pk_${this.mode}_${row.keyId}`,
      allowedOrigins: row.allowedOrigins,
      createdAt: row.createdAt.toISOString(),
      lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
      revokedAt: row.revokedAt?.toISOString() ?? null,
    };
  }
}

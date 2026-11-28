import { Injectable } from "@nestjs/common";

import type { AuthPrincipal, RequestMeta } from "../../common/auth/auth-principal";
import { Errors } from "../../common/http/app-exception";
import { PrismaService } from "../../database/prisma.service";
import { AuditService } from "../../infrastructure/audit/audit.service";
import type { AttachTaxDocumentInput } from "../../shared";
import { FilesService } from "../files/files.service";

const PURPOSE = "COMPLIANCE_DOCUMENT";

@Injectable()
export class TaxDocumentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly files: FilesService,
    private readonly audit: AuditService,
  ) {}

  async attach(principal: AuthPrincipal, obligationId: string, input: AttachTaxDocumentInput, meta: RequestMeta): Promise<void> {
    const obligation = await this.prisma.taxObligation.findUnique({ where: { id: obligationId }, select: { countryCode: true } });
    if (!obligation) {
      throw Errors.notFound();
    }
    const file = await this.prisma.storedFile.findFirst({ where: { id: input.fileId, ownerUserId: principal.userId, purpose: PURPOSE, status: "VERIFIED" }, select: { id: true } });
    if (!file) {
      throw Errors.validation({ fileId: ["Upload the document again."] });
    }
    await this.prisma.$transaction(async (tx) => {
      const created = await tx.taxDocument.create({ data: { obligationId, fileId: file.id, name: input.name, uploadedBy: principal.userId }, select: { id: true } });
      await this.audit.record(
        { actor: this.actor(principal), action: "tax.document_added", resourceType: "tax_document", resourceId: created.id, countryCode: obligation.countryCode, after: { obligationId, name: input.name }, meta },
        tx,
      );
    });
  }

  async downloadUrl(principal: AuthPrincipal, documentId: string, meta: RequestMeta) {
    const document = await this.prisma.taxDocument.findUnique({ where: { id: documentId }, select: { fileId: true } });
    if (!document) {
      throw Errors.notFound();
    }
    return this.files.linkedDownloadUrl(document.fileId, PURPOSE, principal, meta);
  }

  async remove(principal: AuthPrincipal, documentId: string, meta: RequestMeta): Promise<void> {
    const document = await this.prisma.taxDocument.findUnique({ where: { id: documentId }, select: { id: true, name: true, obligation: { select: { countryCode: true } } } });
    if (!document) {
      throw Errors.notFound();
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.taxDocument.delete({ where: { id: document.id } });
      await this.audit.record(
        { actor: this.actor(principal), action: "tax.document_removed", resourceType: "tax_document", resourceId: document.id, countryCode: document.obligation.countryCode, before: { name: document.name }, meta },
        tx,
      );
    });
  }

  private actor(principal: AuthPrincipal) {
    return { userId: principal.userId, role: principal.role };
  }
}

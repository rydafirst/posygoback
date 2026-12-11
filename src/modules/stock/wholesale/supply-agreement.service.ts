import { Injectable } from "@nestjs/common";

import type { AuthPrincipal, RequestMeta } from "../../../common/auth/auth-principal";
import type { SellerCountry } from "../../../common/auth/selected-country";
import { Errors } from "../../../common/http/app-exception";
import { type DatabaseClient, PrismaService } from "../../../database/prisma.service";
import { AuditService } from "../../../infrastructure/audit/audit.service";
import type { AcceptAgreementInput, RequiredAgreementView, WholesaleProgrammeView } from "../../../shared";
import { LegalDocumentsRepository, toLegalView } from "../../onboarding/agreements/legal-documents.repository";
import { signatureColumns, toCertificate } from "../../onboarding/agreements/signatures";
import { vendorIdOf } from "../../onboarding/scope";
import { VatRegistrationsService } from "./vat-registrations.service";
import { WholesaleCountriesService } from "./wholesale-countries.service";

@Injectable()
export class SupplyAgreementService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly countries: WholesaleCountriesService,
    private readonly legal: LegalDocumentsRepository,
    private readonly audit: AuditService,
    private readonly registrations: VatRegistrationsService,
  ) {}

  async programme(country: SellerCountry): Promise<WholesaleProgrammeView> {
    const [wholesale, vatRegistration] = await Promise.all([this.countries.find(country.countryCode), this.registrations.view(country.vendorId, country.countryCode)]);
    if (!wholesale || vatRegistration.status === "VERIFIED") {
      return {
        countryCode: country.countryCode,
        commercialModel: "FULFILMENT",
        settings: { settlementDays: 0, payoutDayOfMonth: 1, blockedCategories: [], registeredSellersMayFulfil: false },
        agreement: null,
        vatRegistration,
      };
    }
    const { settlementDays, payoutDayOfMonth, blockedCategories, registeredSellersMayFulfil } = wholesale.settings;
    return {
      countryCode: wholesale.code,
      commercialModel: "WHOLESALE",
      settings: { settlementDays, payoutDayOfMonth, blockedCategories, registeredSellersMayFulfil },
      agreement: await this.agreementFor(country.vendorId, wholesale.code),
      vatRegistration,
    };
  }

  async accept(principal: AuthPrincipal, country: SellerCountry, documentId: string, input: AcceptAgreementInput, meta: RequestMeta): Promise<WholesaleProgrammeView> {
    const vendorId = vendorIdOf(principal);
    await this.countries.requireFor(vendorId, country.countryCode);
    const latest = await this.legal.latest(country.countryCode, "SUPPLY_AGREEMENT");
    if (!latest) {
      throw Errors.notFound("The supply agreement for this country isn't published yet.");
    }
    if (latest.id !== documentId) {
      throw Errors.invalidTransition("A newer version of this agreement has been published. Review the latest version.");
    }
    if (!input.signature) {
      throw Errors.validation({ signature: ["Sign the agreement to accept it."] });
    }
    await this.prisma.$transaction(async (tx) => {
      await this.legal.accept({ vendorId, legalDocumentId: latest.id, acceptedBy: principal.userId, ip: meta.ip, userAgent: meta.userAgent, ...signatureColumns(input.signature!, latest.body) }, tx);
      await this.audit.record(
        {
          actor: { userId: principal.userId, role: principal.role },
          action: "wholesale.agreement_accepted",
          resourceType: "legal_document",
          resourceId: latest.id,
          vendorId,
          countryCode: country.countryCode,
          after: { version: latest.version },
          meta,
        },
        tx,
      );
    });
    return this.programme(country);
  }

  async assertAccepted(vendorId: string, countryCode: string, client: DatabaseClient = this.prisma): Promise<void> {
    const latest = await this.legal.latest(countryCode, "SUPPLY_AGREEMENT", client);
    const accepted = latest ? await this.legal.acceptances(vendorId, [latest.id], client) : new Map();
    if (!latest || !accepted.has(latest.id)) {
      throw Errors.agreementRequired("Sign the latest supply agreement for this country first.");
    }
  }

  private async agreementFor(vendorId: string, countryCode: string): Promise<RequiredAgreementView | null> {
    const latest = await this.legal.latest(countryCode, "SUPPLY_AGREEMENT");
    if (!latest) {
      return null;
    }
    const acceptance = (await this.legal.acceptances(vendorId, [latest.id])).get(latest.id);
    return { document: toLegalView(latest), acceptedAt: acceptance?.acceptedAt.toISOString() ?? null, certificate: acceptance ? toCertificate(acceptance, latest, acceptance.acceptor.email) : null };
  }
}

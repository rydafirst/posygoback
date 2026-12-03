import { Module } from "@nestjs/common";

import { CountriesModule } from "../countries/countries.module";
import { FinanceModule } from "../finance/finance.module";
import { FilesModule } from "../files/files.module";
import { IdentityModule } from "../identity/identity.module";
import { ActivationFeeRepository } from "./activation/activation-fee.repository";
import { ActivationFeesService } from "./activation/activation-fees.service";
import { ActivationNoticesService } from "./activation/activation-notices.service";
import { ActivationPaymentsService } from "./activation/activation-payments.service";
import { AdminActivationFeesController, VendorActivationController } from "./activation/activation.controllers";
import { AdminLegalController, PublicLegalController, VendorAgreementsController } from "./agreements/agreements.controllers";
import { AgreementsService } from "./agreements/agreements.service";
import { StandardAgreementsPublisher } from "./agreements/standard-agreements.publisher";
import { LegalDocumentsRepository } from "./agreements/legal-documents.repository";
import { VendorCountriesController } from "./countries/vendor-countries.controller";
import { VendorCountriesService } from "./countries/vendor-countries.service";
import { SellerRequirementsController } from "./requirements/seller-requirements.controller";
import { SellerRequirementsService } from "./requirements/seller-requirements.service";
import { InvitationsService } from "./team/invitations.service";
import { InvitationsController, TeamController } from "./team/team.controllers";
import { TeamService } from "./team/team.service";
import { VendorActivationService } from "./vendor-activation.service";
import { VendorStandingService } from "./vendor-standing.service";
import { IdentityProviderRegistry } from "./verification/identity-provider";
import { VendorIdentityService } from "./verification/vendor-identity.service";
import { VendorVerificationService } from "./verification/vendor-verification.service";
import { AdminVerificationsController, VendorVerificationController } from "./verification/verification.controllers";
import { VerificationReviewService } from "./verification/verification-review.service";
import { VerificationStore } from "./verification/verification.store";

@Module({
  imports: [CountriesModule, FilesModule, FinanceModule, IdentityModule],
  controllers: [
    VendorVerificationController,
    AdminVerificationsController,
    VendorAgreementsController,
    PublicLegalController,
    AdminLegalController,
    TeamController,
    InvitationsController,
    VendorCountriesController,
    SellerRequirementsController,
    VendorActivationController,
    AdminActivationFeesController,
  ],
  providers: [
    VerificationStore,
    IdentityProviderRegistry,
    VendorVerificationService,
    VendorIdentityService,
    VerificationReviewService,
    VendorActivationService,
    LegalDocumentsRepository,
    AgreementsService,
    StandardAgreementsPublisher,
    TeamService,
    InvitationsService,
    VendorCountriesService,
    SellerRequirementsService,
    VendorStandingService,
    ActivationNoticesService,
    ActivationPaymentsService,
    ActivationFeeRepository,
    ActivationFeesService,
  ],
  exports: [VendorStandingService, VendorActivationService, SellerRequirementsService, LegalDocumentsRepository],
})
export class OnboardingModule {}

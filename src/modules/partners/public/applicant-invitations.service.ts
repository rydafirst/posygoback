import { Injectable } from "@nestjs/common";

import type { RequestMeta } from "../../../common/auth/auth-principal";
import { Errors } from "../../../common/http/app-exception";
import { PrismaService } from "../../../database/prisma.service";
import { StaffService } from "../../staff/staff.service";

const MAX_INVITATIONS = 3;
const FOLLOW_UP_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;
const UPKEEP_META: RequestMeta = { ip: "system", userAgent: "Partner upkeep", correlationId: "partner-invitation-resend" };

interface Applicant {
  id: string;
  status: string;
  contactEmail: string;
  countryCode: string;
}

@Injectable()
export class ApplicantInvitationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly staff: StaffService,
  ) {}

  async resend(applicant: Applicant, meta: RequestMeta): Promise<void> {
    if (applicant.status !== "APPLIED") {
      throw Errors.invalidTransition("They've already set up their account.");
    }
    await this.invite(applicant, meta);
  }

  async resendExpired(now: Date = new Date()): Promise<number> {
    const applicants = await this.prisma.fulfilmentPartner.findMany({
      where: {
        status: "APPLIED",
        createdAt: { gte: new Date(now.getTime() - FOLLOW_UP_DAYS * DAY_MS) },
        invitations: { none: { status: "PENDING", expiresAt: { gt: now } } },
      },
      select: { id: true, status: true, contactEmail: true, countryCode: true, _count: { select: { invitations: true } } },
    });
    const due = applicants.filter((applicant) => applicant._count.invitations < MAX_INVITATIONS);
    for (const applicant of due) {
      await this.invite(applicant, UPKEEP_META);
    }
    return due.length;
  }

  private invite(applicant: Applicant, meta: RequestMeta): Promise<void> {
    return this.staff.inviteApplicant({ email: applicant.contactEmail, role: "FULFILMENT_PARTNER", countryCode: applicant.countryCode, partnerId: applicant.id }, meta);
  }
}

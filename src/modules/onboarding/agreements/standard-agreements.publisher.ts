import { Injectable, type OnApplicationBootstrap } from "@nestjs/common";

import { programmeAgreementsFor, standardAgreementsFor } from "../../../database/agreements/standard-agreements";
import { PrismaService } from "../../../database/prisma.service";
import { wholesaleSettings } from "../../../shared";

@Injectable()
export class StandardAgreementsPublisher implements OnApplicationBootstrap {
  constructor(private readonly prisma: PrismaService) {}

  async onApplicationBootstrap(): Promise<void> {
    const published = await this.prisma.legalDocument.findMany({ distinct: ["countryCode", "kind"], select: { countryCode: true, kind: true } });
    const inUse = new Set(published.map((document) => `${document.countryCode}:${document.kind}`));
    const countries = [...new Set(published.map((document) => document.countryCode))];
    const updates = countries.flatMap((code) => standardAgreementsFor(code)).filter((document) => inUse.has(`${document.countryCode}:${document.kind}`));
    const wholesale = await this.prisma.country.findMany({ where: { commercialModel: "WHOLESALE" }, select: { code: true, config: true } });
    const programmes = wholesale.flatMap((country) => programmeAgreementsFor(country.code, wholesaleSettings(country.config as { wholesale?: unknown })));
    const documents = [...updates, ...programmes];
    if (documents.length > 0) {
      await this.prisma.legalDocument.createMany({ data: documents, skipDuplicates: true });
    }
  }
}

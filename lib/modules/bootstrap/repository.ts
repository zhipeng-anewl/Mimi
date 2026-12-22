import { and, eq, inArray } from "drizzle-orm";

import { getDb } from "@/lib/db/client";
import {
  agreementVersions,
  campuses,
  dormZones,
  featureFlags,
} from "@/lib/db/schema";
import type { AgreementType } from "@/lib/db/schema/enums";

import type { BootstrapRepository } from "./service";

export function createDrizzleBootstrapRepository(): BootstrapRepository {
  return {
    async getActiveCampus() {
      const rows = await getDb()
        .select({ id: campuses.id, name: campuses.name })
        .from(campuses)
        .where(eq(campuses.status, "active"))
        .limit(1);

      return rows[0] ?? null;
    },

    async getActiveZone() {
      const rows = await getDb()
        .select({ id: dormZones.id, name: dormZones.name })
        .from(dormZones)
        .where(eq(dormZones.status, "active"))
        .limit(1);

      return rows[0] ?? null;
    },

    async getPublishedAgreements() {
      const rows = await getDb()
        .select({
          agreementType: agreementVersions.agreementType,
          version: agreementVersions.version,
        })
        .from(agreementVersions)
        .where(
          and(
            eq(agreementVersions.status, "published"),
            inArray(agreementVersions.agreementType, ["user", "privacy"]),
          ),
        );

      const result: Partial<Record<AgreementType, string>> = {};

      for (const row of rows) {
        result[row.agreementType as AgreementType] = row.version;
      }

      return result;
    },

    async getFeatureFlags() {
      const rows = await getDb()
        .select({ key: featureFlags.key, enabled: featureFlags.enabled })
        .from(featureFlags);

      return Object.fromEntries(rows.map((row) => [row.key, row.enabled]));
    },
  };
}

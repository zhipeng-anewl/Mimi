import type { AgreementType } from "@/lib/db/schema/enums";

export interface BootstrapRepository {
  getActiveCampus(): Promise<{ id: string; name: string } | null>;
  getActiveZone(): Promise<{ id: string; name: string } | null>;
  getPublishedAgreements(): Promise<
    Partial<Record<AgreementType, string>>
  >;
  getFeatureFlags(): Promise<Record<string, boolean>>;
}

export interface BootstrapResult {
  readonly campus: { id: string; name: string } | null;
  readonly zone: { id: string; name: string } | null;
  readonly agreementVersions: Partial<Record<AgreementType, string>>;
  readonly features: Record<string, boolean>;
  readonly serverTime: string;
}

export async function getBootstrap(
  repository: BootstrapRepository,
  now: Date = new Date(),
): Promise<BootstrapResult> {
  const [campus, zone, agreementVersions, features] = await Promise.all([
    repository.getActiveCampus(),
    repository.getActiveZone(),
    repository.getPublishedAgreements(),
    repository.getFeatureFlags(),
  ]);

  return {
    campus,
    zone,
    agreementVersions,
    features,
    serverTime: now.toISOString(),
  };
}

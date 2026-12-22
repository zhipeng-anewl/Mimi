import type {
  CourierAvailabilityStatus,
  CourierStatus,
  MerchantStatus,
  UserRole,
} from "@/lib/db/schema/enums";

export interface AccountRolesInput {
  readonly userId: string;
  readonly roles: readonly UserRole[];
  readonly activeRole: UserRole;
}

export interface AccountMerchantSummary {
  readonly id: string;
  readonly name: string;
  readonly status: MerchantStatus;
}

export interface AccountCourierSummary {
  readonly status: CourierStatus;
  readonly availabilityStatus: CourierAvailabilityStatus;
}

export interface AccountRolesView {
  readonly activeRole: UserRole;
  readonly roles: readonly UserRole[];
  readonly merchant: AccountMerchantSummary | null;
  readonly courier: AccountCourierSummary | null;
}

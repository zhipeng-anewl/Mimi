import type {
  MerchantStaffRole,
  MerchantStaffStatus,
  MerchantStatus,
  MerchantSubMchStatus,
} from "@/lib/db/schema/enums";
import type { AuditLogInput } from "@/lib/modules/audit/audit-log";

export interface MerchantPaymentProfile {
  readonly merchantId: string;
  readonly name: string;
  readonly subMchId: string | null;
  readonly subMchStatus: MerchantSubMchStatus;
}

export interface MerchantRecord {
  readonly id: string;
  readonly zoneId: string;
  readonly name: string;
  readonly description: string;
  readonly logoFileId: string | null;
  readonly pickupPointId: string | null;
  readonly status: MerchantStatus;
  readonly acceptingOrders: boolean;
  readonly prepMinutes: number;
  readonly minOrderCents: number;
  readonly packFeeCents: number;
  readonly supportsSelfDelivery: boolean;
  readonly supportsPlatformDelivery: boolean;
  readonly commissionRateBps: number | null;
  readonly wechatSubMchId: string | null;
  readonly wechatSubMchStatus: MerchantSubMchStatus;
  readonly contactPhoneCiphertext: string;
  readonly contactPhoneIv: string;
  readonly piiKeyVersion: number;
  readonly contactPhoneLast4: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface MerchantStaffRecord {
  readonly id: string;
  readonly merchantId: string;
  readonly userId: string;
  readonly role: MerchantStaffRole;
  readonly status: MerchantStaffStatus;
}

export interface MerchantView {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly logoFileId: string | null;
  readonly pickupPointId: string | null;
  readonly status: MerchantStatus;
  readonly acceptingOrders: boolean;
  readonly prepMinutes: number;
  readonly minOrderCents: number;
  readonly packFeeCents: number;
  readonly supportsSelfDelivery: boolean;
  readonly supportsPlatformDelivery: boolean;
  readonly contactPhoneMasked: string;
}

export interface MerchantAdminView extends MerchantView {
  readonly ownerUserId: string | null;
  readonly ownerDisplayName: string | null;
}

export interface MerchantContext {
  readonly merchant: MerchantRecord;
  readonly staff: MerchantStaffRecord;
}

export interface MerchantApplicationInput {
  readonly name: string;
  readonly description?: string;
  readonly contactPhone: string;
  readonly pickupPointId?: string | null;
}

export interface MerchantProfileInput {
  readonly name?: string;
  readonly description?: string;
  readonly logoFileId?: string | null;
  readonly pickupPointId?: string | null;
  readonly acceptingOrders?: boolean;
  readonly prepMinutes?: number;
  readonly minOrderCents?: number;
  readonly packFeeCents?: number;
  readonly supportsSelfDelivery?: boolean;
  readonly supportsPlatformDelivery?: boolean;
  readonly contactPhone?: string;
}

export interface EncryptedPhone {
  readonly ciphertext: string;
  readonly iv: string;
  readonly keyVersion: number;
  readonly last4: string;
}

export interface MerchantRepository {
  findActiveZoneId(): Promise<string | null>;
  findUser(userId: string): Promise<{
    id: string;
    displayName: string | null;
    status: "active" | "disabled";
  } | null>;
  findStaffByUserId(userId: string): Promise<MerchantContext | null>;
  findStaff(
    userId: string,
    merchantId: string,
  ): Promise<MerchantStaffRecord | null>;
  findMerchantById(merchantId: string): Promise<MerchantRecord | null>;
  listMerchants(): Promise<MerchantAdminView[]>;
  listActiveMerchants(): Promise<MerchantView[]>;
  applyMerchant(input: {
    userId: string;
    zoneId: string;
    name: string;
    description: string;
    pickupPointId: string | null;
    phone: EncryptedPhone;
  }): Promise<MerchantRecord>;
  approveMerchant(merchantId: string, audit?: AuditLogInput): Promise<void>;
  setMerchantStatus(
    merchantId: string,
    status: "rejected" | "suspended" | "closed",
    audit?: AuditLogInput,
  ): Promise<void>;
  updateMerchantProfile(
    merchantId: string,
    input: {
      name?: string;
      description?: string;
      logoFileId?: string | null;
      pickupPointId?: string | null;
      acceptingOrders?: boolean;
      prepMinutes?: number;
      minOrderCents?: number;
      packFeeCents?: number;
      supportsSelfDelivery?: boolean;
      supportsPlatformDelivery?: boolean;
      phone?: EncryptedPhone;
    },
  ): Promise<MerchantRecord>;
  countProducts(merchantId: string): Promise<number>;
}

import type { AuditLogInput } from "@/lib/modules/audit/audit-log";
import {
  encryptSecret,
  type SecretBoxKeyring,
} from "@/lib/modules/privacy/secret-box";
import { DomainError } from "@/lib/shared/errors";

import type {
  EncryptedPhone,
  MerchantApplicationInput,
  MerchantContext,
  MerchantPaymentProfile,
  MerchantProfileInput,
  MerchantRecord,
  MerchantRepository,
  MerchantView,
} from "./types";
import { toMerchantView } from "./view";

const PHONE_PATTERN = /^1[3-9]\d{9}$/;

export interface MerchantServiceDependencies {
  readonly repository: MerchantRepository;
  readonly piiKeyring: SecretBoxKeyring;
}

function normalizeName(value: string): string {
  const name = value.trim();

  if (name.length === 0 || name.length > 120) {
    throw new DomainError(
      "INVALID_MERCHANT_NAME",
      "商家名称不能为空且不能超过 120 字",
      400,
    );
  }

  return name;
}

function normalizeDescription(value: string | undefined): string {
  const description = (value ?? "").trim();

  if (description.length > 2_000) {
    throw new DomainError(
      "INVALID_MERCHANT_DESCRIPTION",
      "商家介绍不能超过 2000 字",
      400,
    );
  }

  return description;
}

function assertPhone(phone: string): string {
  const normalized = phone.replace(/\s/g, "");

  if (!PHONE_PATTERN.test(normalized)) {
    throw new DomainError("INVALID_PHONE", "请输入正确的 11 位手机号", 400);
  }

  return normalized;
}

function encryptPhone(
  phone: string,
  keyring: SecretBoxKeyring,
): EncryptedPhone {
  const normalized = assertPhone(phone);
  const encrypted = encryptSecret(normalized, keyring);

  return {
    ciphertext: encrypted.ciphertext,
    iv: encrypted.iv,
    keyVersion: encrypted.keyVersion,
    last4: normalized.slice(-4),
  };
}

function assertNonNegativeInteger(value: number, field: string): number {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new DomainError("INVALID_NUMBER", `${field}必须是非负整数`, 400);
  }

  return value;
}

export async function applyMerchant(
  userId: string,
  input: MerchantApplicationInput,
  deps: MerchantServiceDependencies,
): Promise<MerchantView> {
  const user = await deps.repository.findUser(userId);

  if (user === null || user.status !== "active") {
    throw new DomainError("ACCOUNT_DISABLED", "账号不可用", 403);
  }

  const existing = await deps.repository.findStaffByUserId(userId);

  if (existing !== null) {
    throw new DomainError(
      "MERCHANT_APPLICATION_EXISTS",
      "该账号已经提交过商家申请",
      409,
    );
  }

  const zoneId = await deps.repository.findActiveZoneId();

  if (zoneId === null) {
    throw new DomainError(
      "ZONE_NOT_CONFIGURED",
      "当前配送区域尚未配置",
      503,
    );
  }

  const name = normalizeName(input.name);
  const description = normalizeDescription(input.description);
  const phone = encryptPhone(input.contactPhone, deps.piiKeyring);

  const merchant = await deps.repository.applyMerchant({
    userId,
    zoneId,
    name,
    description,
    pickupPointId: input.pickupPointId ?? null,
    phone,
  });

  return toMerchantView(merchant);
}

export async function approveMerchant(
  merchantId: string,
  deps: MerchantServiceDependencies,
  audit?: AuditLogInput,
): Promise<void> {
  const merchant = await deps.repository.findMerchantById(merchantId);

  if (merchant === null) {
    throw new DomainError("MERCHANT_NOT_FOUND", "商家不存在", 404);
  }

  if (merchant.status === "active") {
    throw new DomainError("MERCHANT_ALREADY_ACTIVE", "商家已通过审核", 409);
  }

  await deps.repository.approveMerchant(merchantId, audit);
}

export async function rejectMerchant(
  merchantId: string,
  deps: MerchantServiceDependencies,
  audit?: AuditLogInput,
): Promise<void> {
  const merchant = await deps.repository.findMerchantById(merchantId);

  if (merchant === null) {
    throw new DomainError("MERCHANT_NOT_FOUND", "商家不存在", 404);
  }

  await deps.repository.setMerchantStatus(merchantId, "rejected", audit);
}

export async function suspendMerchant(
  merchantId: string,
  deps: MerchantServiceDependencies,
  audit?: AuditLogInput,
): Promise<void> {
  const merchant = await deps.repository.findMerchantById(merchantId);

  if (merchant === null) {
    throw new DomainError("MERCHANT_NOT_FOUND", "商家不存在", 404);
  }

  await deps.repository.setMerchantStatus(merchantId, "suspended", audit);
}

export async function listActiveMerchants(
  deps: MerchantServiceDependencies,
): Promise<MerchantView[]> {
  return deps.repository.listActiveMerchants();
}

export async function getMerchantApplicationForUser(
  userId: string,
  deps: MerchantServiceDependencies,
): Promise<MerchantView | null> {
  const context = await deps.repository.findStaffByUserId(userId);

  return context === null ? null : toMerchantView(context.merchant);
}

export async function listMerchantsForAdmin(
  deps: MerchantServiceDependencies,
) {
  return deps.repository.listMerchants();
}

export async function getMerchantPaymentProfile(
  merchantId: string,
  deps: MerchantServiceDependencies,
): Promise<MerchantPaymentProfile> {
  const merchant = await deps.repository.findMerchantById(merchantId);

  if (merchant === null) {
    throw new DomainError("MERCHANT_NOT_FOUND", "商家不存在", 404);
  }

  return {
    merchantId: merchant.id,
    name: merchant.name,
    subMchId: merchant.wechatSubMchId,
    subMchStatus: merchant.wechatSubMchStatus,
  };
}

export async function getMerchantView(
  merchantId: string,
  deps: MerchantServiceDependencies,
): Promise<MerchantView> {
  const merchant = await deps.repository.findMerchantById(merchantId);

  if (merchant === null || merchant.status !== "active") {
    throw new DomainError("MERCHANT_NOT_FOUND", "商家不存在或未营业", 404);
  }

  return toMerchantView(merchant);
}

export async function requireMerchantContext(
  userId: string,
  deps: MerchantServiceDependencies,
): Promise<MerchantContext> {
  const context = await deps.repository.findStaffByUserId(userId);

  if (context === null) {
    throw new DomainError("MERCHANT_NOT_FOUND", "当前账号没有商家身份", 403);
  }

  if (context.staff.status !== "active") {
    throw new DomainError("MERCHANT_SUSPENDED", "商家账号已被停用", 403);
  }

  if (context.merchant.status !== "active") {
    throw new DomainError(
      "MERCHANT_PENDING",
      "商家申请尚未通过审核",
      403,
    );
  }

  return context;
}

export function assertMerchantOwner(context: MerchantContext): void {
  if (context.staff.role !== "owner") {
    throw new DomainError("FORBIDDEN", "只有店铺所有者可以执行该操作", 403);
  }
}

export async function updateMerchantProfile(
  context: MerchantContext,
  input: MerchantProfileInput,
  deps: MerchantServiceDependencies,
): Promise<MerchantView> {
  assertMerchantOwner(context);

  const update: Parameters<MerchantRepository["updateMerchantProfile"]>[1] = {};

  if (input.name !== undefined) {
    update.name = normalizeName(input.name);
  }

  if (input.description !== undefined) {
    update.description = normalizeDescription(input.description);
  }

  if (input.logoFileId !== undefined) {
    update.logoFileId = input.logoFileId;
  }

  if (input.pickupPointId !== undefined) {
    update.pickupPointId = input.pickupPointId;
  }

  if (input.acceptingOrders !== undefined) {
    update.acceptingOrders = input.acceptingOrders;
  }

  if (input.prepMinutes !== undefined) {
    const prepMinutes = assertNonNegativeInteger(
      input.prepMinutes,
      "预计出餐时间",
    );

    if (prepMinutes > 180) {
      throw new DomainError(
        "INVALID_PREP_MINUTES",
        "预计出餐时间不能超过 180 分钟",
        400,
      );
    }

    update.prepMinutes = prepMinutes;
  }

  if (input.minOrderCents !== undefined) {
    update.minOrderCents = assertNonNegativeInteger(
      input.minOrderCents,
      "起送价",
    );
  }

  if (input.packFeeCents !== undefined) {
    update.packFeeCents = assertNonNegativeInteger(
      input.packFeeCents,
      "打包费",
    );
  }

  if (input.supportsSelfDelivery !== undefined) {
    update.supportsSelfDelivery = input.supportsSelfDelivery;
  }

  if (input.supportsPlatformDelivery !== undefined) {
    update.supportsPlatformDelivery = input.supportsPlatformDelivery;
  }

  if (input.contactPhone !== undefined) {
    update.phone = encryptPhone(input.contactPhone, deps.piiKeyring);
  }

  const merchant = await deps.repository.updateMerchantProfile(
    context.merchant.id,
    update,
  );

  return toMerchantView(merchant);
}

export async function getMerchantDashboard(
  context: MerchantContext,
  deps: MerchantServiceDependencies,
): Promise<{
  merchant: MerchantView;
  productCount: number;
}> {
  return {
    merchant: toMerchantView(context.merchant),
    productCount: await deps.repository.countProducts(context.merchant.id),
  };
}

export function toMerchantAdminView(
  merchant: MerchantRecord,
): MerchantView {
  return toMerchantView(merchant);
}

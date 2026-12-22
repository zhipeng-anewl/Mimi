import type { MerchantRecord, MerchantView } from "./types";

export function maskMerchantPhone(last4: string): string {
  return `*******${last4}`;
}

export function toMerchantView(merchant: MerchantRecord): MerchantView {
  return {
    id: merchant.id,
    name: merchant.name,
    description: merchant.description,
    logoFileId: merchant.logoFileId,
    pickupPointId: merchant.pickupPointId,
    status: merchant.status,
    acceptingOrders: merchant.acceptingOrders,
    prepMinutes: merchant.prepMinutes,
    minOrderCents: merchant.minOrderCents,
    packFeeCents: merchant.packFeeCents,
    supportsSelfDelivery: merchant.supportsSelfDelivery,
    supportsPlatformDelivery: merchant.supportsPlatformDelivery,
    contactPhoneMasked: maskMerchantPhone(merchant.contactPhoneLast4),
  };
}

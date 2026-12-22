import { request } from "../utils/request";

export interface MerchantSummary {
  id: string;
  name: string;
  description: string;
  logoFileId: string | null;
  status: string;
  acceptingOrders: boolean;
  prepMinutes: number;
  minOrderCents: number;
  packFeeCents: number;
  supportsSelfDelivery: boolean;
  supportsPlatformDelivery: boolean;
  contactPhoneMasked: string;
}

export interface SkuView {
  id: string;
  name: string;
  priceCents: number;
  stockQuantity: number;
  reservedQuantity: number;
  availableQuantity: number | null;
  unlimitedStock: boolean;
  status: string;
  soldOut: boolean;
}

export interface ProductView {
  id: string;
  name: string;
  description: string;
  imageFileId: string | null;
  status: string;
  displayOrder: number;
  skus: SkuView[];
}

export interface StorefrontResult {
  merchant: MerchantSummary;
  products: ProductView[];
}

export async function fetchMerchants(): Promise<MerchantSummary[]> {
  const result = await request<{ merchants: MerchantSummary[] }>({
    path: "/api/v1/merchants",
  });

  return result.merchants;
}

export function fetchStorefront(merchantId: string): Promise<StorefrontResult> {
  return request<StorefrontResult>({
    path: `/api/v1/merchants/${merchantId}`,
  });
}

export interface MerchantApplicationInput {
  name: string;
  description?: string;
  contactPhone: string;
}

export async function fetchMerchantApplication(
  token: string,
): Promise<MerchantSummary | null> {
  const result = await request<{ merchant: MerchantSummary | null }>({
    path: "/api/v1/merchant/application",
    token,
  });

  return result.merchant;
}

export async function applyMerchant(
  token: string,
  input: MerchantApplicationInput,
): Promise<MerchantSummary> {
  const result = await request<{ merchant: MerchantSummary }>({
    path: "/api/v1/merchant/apply",
    method: "POST",
    data: input,
    token,
  });

  return result.merchant;
}

import type {
  MerchantSummary,
  ProductView,
  SkuView,
} from "./merchants";
import { request } from "../utils/request";

export interface MerchantDashboardResult {
  merchant: MerchantSummary;
  productCount: number;
  pendingAcceptanceCount: number;
  todayOrderCount: number;
  todayRevenueCents: number;
  staffRole: string;
}

export interface MerchantProfileInput {
  name?: string;
  description?: string;
  acceptingOrders?: boolean;
  prepMinutes?: number;
  minOrderCents?: number;
  packFeeCents?: number;
  supportsSelfDelivery?: boolean;
  supportsPlatformDelivery?: boolean;
  contactPhone?: string;
}

export interface MerchantSkuInput {
  name: string;
  priceCents: number;
  stockQuantity: number;
  unlimitedStock: boolean;
  status?: string;
}

export interface MerchantProductCreateInput {
  name: string;
  description?: string;
  status: string;
  skus: MerchantSkuInput[];
}

export interface MerchantSkuUpdateInput {
  name?: string;
  priceCents?: number;
  stockQuantity?: number;
  unlimitedStock?: boolean;
  status?: string;
}

export function fetchMerchantDashboard(
  token: string,
): Promise<MerchantDashboardResult> {
  return request<MerchantDashboardResult>({
    path: "/api/v1/merchant/dashboard",
    token,
  });
}

export async function updateMerchantProfile(
  token: string,
  input: MerchantProfileInput,
): Promise<MerchantSummary> {
  const result = await request<{ merchant: MerchantSummary }>({
    path: "/api/v1/merchant/profile",
    method: "PUT",
    data: input,
    token,
  });

  return result.merchant;
}

export async function fetchMerchantProducts(
  token: string,
): Promise<ProductView[]> {
  const result = await request<{ products: ProductView[] }>({
    path: "/api/v1/merchant/products",
    token,
  });

  return result.products;
}

export async function fetchMerchantProduct(
  token: string,
  productId: string,
): Promise<ProductView> {
  const result = await request<{ product: ProductView }>({
    path: `/api/v1/merchant/products/${productId}`,
    token,
  });

  return result.product;
}

export async function createMerchantProduct(
  token: string,
  input: MerchantProductCreateInput,
): Promise<ProductView> {
  const result = await request<{ product: ProductView }>({
    path: "/api/v1/merchant/products",
    method: "POST",
    data: input,
    token,
  });

  return result.product;
}

export async function updateMerchantProduct(
  token: string,
  productId: string,
  input: {
    name?: string;
    description?: string;
    status?: string;
    displayOrder?: number;
  },
): Promise<ProductView> {
  const result = await request<{ product: ProductView }>({
    path: `/api/v1/merchant/products/${productId}`,
    method: "PUT",
    data: input,
    token,
  });

  return result.product;
}

export async function setProductSoldOut(
  token: string,
  productId: string,
  soldOut: boolean,
): Promise<ProductView> {
  const result = await request<{ product: ProductView }>({
    path: `/api/v1/merchant/products/${productId}/sold-out`,
    method: "POST",
    data: { soldOut },
    token,
  });

  return result.product;
}

export async function updateMerchantSku(
  token: string,
  skuId: string,
  input: MerchantSkuUpdateInput,
): Promise<SkuView> {
  const result = await request<{ sku: SkuView }>({
    path: `/api/v1/merchant/skus/${skuId}`,
    method: "PUT",
    data: input,
    token,
  });

  return result.sku;
}

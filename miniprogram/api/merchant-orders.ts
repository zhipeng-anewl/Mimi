import type { PublicOrder } from "./orders";
import { request } from "../utils/request";

export interface MerchantOrder extends PublicOrder {
  acceptExpiresAt: string | null;
}

export async function fetchMerchantOrders(
  token: string,
  status?: string,
): Promise<MerchantOrder[]> {
  const query = status === undefined ? "" : `?status=${status}`;
  const result = await request<{ orders: MerchantOrder[] }>({
    path: `/api/v1/merchant/orders${query}`,
    token,
  });

  return result.orders;
}

export async function fetchMerchantOrder(
  token: string,
  orderId: string,
): Promise<MerchantOrder> {
  const result = await request<{ order: MerchantOrder }>({
    path: `/api/v1/merchant/orders/${orderId}`,
    token,
  });

  return result.order;
}

export async function acceptMerchantOrder(
  token: string,
  orderId: string,
): Promise<PublicOrder> {
  const result = await request<{ order: PublicOrder }>({
    path: `/api/v1/merchant/orders/${orderId}/accept`,
    method: "POST",
    token,
  });

  return result.order;
}

export async function rejectMerchantOrder(
  token: string,
  orderId: string,
  reason: string,
): Promise<PublicOrder> {
  const result = await request<{ order: PublicOrder }>({
    path: `/api/v1/merchant/orders/${orderId}/reject`,
    method: "POST",
    data: { reason },
    token,
  });

  return result.order;
}

export async function markOrderReady(
  token: string,
  orderId: string,
): Promise<PublicOrder> {
  const result = await request<{ order: PublicOrder }>({
    path: `/api/v1/merchant/orders/${orderId}/ready`,
    method: "POST",
    token,
  });

  return result.order;
}

export async function startSelfDelivery(
  token: string,
  orderId: string,
): Promise<unknown> {
  return request({
    path: `/api/v1/merchant/orders/${orderId}/self-delivery`,
    method: "POST",
    token,
  });
}

export async function completeSelfDelivery(
  token: string,
  orderId: string,
): Promise<unknown> {
  return request({
    path: `/api/v1/merchant/orders/${orderId}/complete-delivery`,
    method: "POST",
    token,
  });
}

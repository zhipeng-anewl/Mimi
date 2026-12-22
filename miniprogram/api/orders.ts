import { request } from "../utils/request";

export interface OrderItemInput {
  skuId: string;
  quantity: number;
}

export interface OrderPreviewAddress {
  addressId: string;
  buildingName: string;
  floor: number;
  room: string;
  contactName: string;
  phoneLast4: string;
}

export interface OrderPreviewItem {
  skuId: string;
  productId: string;
  productName: string;
  skuName: string;
  unitPriceCents: number;
  quantity: number;
  lineTotalCents: number;
  unlimitedStock: boolean;
  availableQuantity: number | null;
}

export interface OrderPreview {
  merchant: {
    merchantId: string;
    name: string;
    pickupPointId: string | null;
    prepMinutes: number;
    minOrderCents: number;
    packFeeCents: number;
    supportsSelfDelivery: boolean;
    supportsPlatformDelivery: boolean;
  };
  address: OrderPreviewAddress;
  items: OrderPreviewItem[];
  deliveryMethod: "downstairs" | "door";
  deliveryProvider: "platform" | "merchant_self";
  deliveryMethods: ("downstairs" | "door")[];
  subtotalCents: number;
  packFeeCents: number;
  deliveryFeeCents: number;
  discountCents: number;
  totalCents: number;
  etaMinAt: string;
  etaMaxAt: string;
}

export interface OrderItemView {
  id: string;
  productName: string;
  skuName: string;
  unitPriceCents: number;
  quantity: number;
  lineTotalCents: number;
}

export interface PublicOrder {
  id: string;
  orderNo: string;
  merchantName: string;
  status: string;
  paymentStatus: string;
  deliveryMethod: string;
  deliveryProvider: string;
  subtotalCents: number;
  packFeeCents: number;
  deliveryFeeCents: number;
  discountCents: number;
  totalCents: number;
  remark: string;
  address: OrderPreviewAddress;
  etaMinAt: string | null;
  etaMaxAt: string | null;
  paymentExpiresAt: string;
  createdAt: string;
  items: OrderItemView[];
}

export interface OrderCheckoutInput {
  merchantId: string;
  addressId: string;
  deliveryMethod: "downstairs" | "door";
  items: OrderItemInput[];
  remark?: string;
}

export async function previewOrder(
  token: string,
  input: OrderCheckoutInput,
): Promise<OrderPreview> {
  const result = await request<{ preview: OrderPreview }>({
    path: "/api/v1/orders/preview",
    method: "POST",
    data: input,
    token,
  });

  return result.preview;
}

export async function createOrder(
  token: string,
  input: OrderCheckoutInput,
  idempotencyKey: string,
): Promise<PublicOrder> {
  const result = await request<{ order: PublicOrder }>({
    path: "/api/v1/orders",
    method: "POST",
    data: input,
    token,
    headers: { "Idempotency-Key": idempotencyKey },
  });

  return result.order;
}

export async function fetchOrders(token: string): Promise<PublicOrder[]> {
  const result = await request<{ orders: PublicOrder[] }>({
    path: "/api/v1/orders",
    token,
  });

  return result.orders;
}

export async function fetchOrder(
  token: string,
  orderId: string,
): Promise<PublicOrder> {
  const result = await request<{ order: PublicOrder }>({
    path: `/api/v1/orders/${orderId}`,
    token,
  });

  return result.order;
}

export async function cancelOrder(
  token: string,
  orderId: string,
  reason?: string,
): Promise<PublicOrder> {
  const result = await request<{
    order: PublicOrder;
    refundAmountCents: number;
  }>({
    path: `/api/v1/orders/${orderId}/cancel`,
    method: "POST",
    data: reason === undefined ? {} : { reason },
    token,
  });

  return result.order;
}

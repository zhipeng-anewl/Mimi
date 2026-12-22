import { randomBytes } from "node:crypto";

import type {
  DeliveryMethod,
  DeliveryProvider,
  OrderActorType,
  OrderStatus,
} from "@/lib/db/schema/enums";
import { notifyInApp } from "@/lib/modules/notifications/service";
import { DomainError } from "@/lib/shared/errors";

import { assertOrderTransition } from "./state-machine";

import type {
  MerchantRefundIntent,
  OrderAddressContext,
  OrderCheckoutItem,
  OrderCreateInput,
  OrderDeliveryContext,
  OrderItemInput,
  OrderMerchantContext,
  OrderPaymentContext,
  OrderPreview,
  OrderRecord,
  OrderRepository,
  MerchantDailyStats,
  OrderSkuRecord,
  PaymentConfirmKind,
  PublicOrder,
  PublicOrderAddress,
} from "./types";

export interface OrderServiceDependencies {
  readonly repository: OrderRepository;
  readonly now?: () => Date;
  readonly maxItemQuantity?: number;
  readonly paymentExpiryMinutes?: number;
  readonly deliveryBufferMinutes?: number;
}

function currentTime(deps: OrderServiceDependencies): Date {
  return deps.now?.() ?? new Date();
}

function toPublicAddress(address: OrderAddressContext): PublicOrderAddress {
  return {
    addressId: address.addressId,
    buildingName: address.buildingName,
    floor: address.floor,
    room: address.room,
    contactName: address.contactName,
    phoneLast4: address.phoneLast4,
  };
}

export function toPublicOrder(order: OrderRecord): PublicOrder {
  return {
    id: order.id,
    orderNo: order.orderNo,
    merchantName: order.merchantSnapshot.name,
    status: order.status,
    paymentStatus: order.paymentStatus,
    deliveryMethod: order.deliveryMethod,
    deliveryProvider: order.deliveryProvider,
    subtotalCents: order.subtotalCents,
    packFeeCents: order.packFeeCents,
    deliveryFeeCents: order.deliveryFeeCents,
    discountCents: order.discountCents,
    totalCents: order.totalCents,
    remark: order.remark,
    address: {
      addressId: order.addressSnapshot.addressId,
      buildingName: order.addressSnapshot.buildingName,
      floor: order.addressSnapshot.floor,
      room: order.addressSnapshot.room,
      contactName: order.addressSnapshot.contactName,
      phoneLast4: order.addressSnapshot.phoneLast4,
    },
    etaMinAt: order.etaMinAt?.toISOString() ?? null,
    etaMaxAt: order.etaMaxAt?.toISOString() ?? null,
    paymentExpiresAt: order.paymentExpiresAt.toISOString(),
    createdAt: order.createdAt.toISOString(),
    items: order.items,
  };
}

function validateItems(
  items: readonly OrderItemInput[],
  maxItemQuantity: number,
): OrderItemInput[] {
  if (items.length === 0) {
    throw new DomainError("ITEMS_REQUIRED", "购物车为空", 400);
  }

  const seen = new Set<string>();
  const normalized: OrderItemInput[] = [];

  for (const item of items) {
    if (seen.has(item.skuId)) {
      throw new DomainError("DUPLICATE_SKU", "同一规格不能重复提交", 400);
    }

    if (
      !Number.isInteger(item.quantity) ||
      item.quantity < 1 ||
      item.quantity > maxItemQuantity
    ) {
      throw new DomainError(
        "INVALID_QUANTITY",
        `商品数量必须在 1-${maxItemQuantity} 之间`,
        400,
      );
    }

    seen.add(item.skuId);
    normalized.push(item);
  }

  return normalized;
}

function resolveDelivery(
  merchant: OrderMerchantContext,
  address: OrderAddressContext,
  requested: DeliveryMethod,
): {
  deliveryMethod: DeliveryMethod;
  deliveryProvider: DeliveryProvider;
  deliveryMethods: DeliveryMethod[];
} {
  if (merchant.status !== "active" || !merchant.acceptingOrders) {
    throw new DomainError("MERCHANT_NOT_OPEN", "商家当前未营业", 409);
  }

  if (address.status !== "active" || address.buildingStatus !== "active") {
    throw new DomainError("ADDRESS_UNAVAILABLE", "收货地址不可用", 400);
  }

  const deliveryMethods: DeliveryMethod[] = [];

  if (address.downstairsEnabled) {
    deliveryMethods.push("downstairs");
  }
  if (address.doorEnabled) {
    deliveryMethods.push("door");
  }

  if (!deliveryMethods.includes(requested)) {
    throw new DomainError(
      "DELIVERY_METHOD_UNAVAILABLE",
      "该楼栋不支持所选配送方式",
      400,
    );
  }

  if (!merchant.supportsPlatformDelivery && !merchant.supportsSelfDelivery) {
    throw new DomainError("MERCHANT_DELIVERY_UNAVAILABLE", "商家暂不提供配送", 409);
  }

  return {
    deliveryMethod: requested,
    deliveryProvider: merchant.supportsPlatformDelivery
      ? "platform"
      : "merchant_self",
    deliveryMethods,
  };
}

function resolveItems(
  requested: readonly OrderItemInput[],
  skus: readonly OrderSkuRecord[],
): OrderCheckoutItem[] {
  const byId = new Map(skus.map((sku) => [sku.id, sku]));

  return requested.map((item) => {
    const sku = byId.get(item.skuId);

    if (sku === undefined) {
      throw new DomainError("SKU_NOT_FOUND", "商品规格不存在", 400);
    }

    if (sku.productStatus !== "active" || sku.skuStatus !== "active") {
      throw new DomainError(
        "SKU_UNAVAILABLE",
        `${sku.productName} ${sku.skuName} 已下架`,
        409,
      );
    }

    const available = sku.unlimitedStock
      ? null
      : sku.stockQuantity - sku.reservedQuantity;

    if (available !== null && available < item.quantity) {
      throw new DomainError(
        "STOCK_CHANGED",
        `${sku.productName} ${sku.skuName} 库存不足`,
        409,
      );
    }

    return {
      skuId: sku.id,
      productId: sku.productId,
      productName: sku.productName,
      skuName: sku.skuName,
      unitPriceCents: sku.priceCents,
      quantity: item.quantity,
      lineTotalCents: sku.priceCents * item.quantity,
      unlimitedStock: sku.unlimitedStock,
      availableQuantity: available,
    };
  });
}

interface CheckoutData {
  readonly merchant: OrderMerchantContext;
  readonly address: OrderAddressContext;
  readonly items: OrderCheckoutItem[];
  readonly deliveryMethod: DeliveryMethod;
  readonly deliveryProvider: DeliveryProvider;
  readonly deliveryMethods: DeliveryMethod[];
  readonly subtotalCents: number;
  readonly packFeeCents: number;
  readonly deliveryFeeCents: number;
  readonly discountCents: number;
  readonly totalCents: number;
  readonly etaMinAt: Date;
  readonly etaMaxAt: Date;
  readonly paymentExpiresAt: Date;
}

async function buildCheckout(
  customerId: string,
  input: Pick<
    OrderCreateInput,
    "merchantId" | "addressId" | "deliveryMethod" | "items"
  >,
  deps: OrderServiceDependencies,
): Promise<CheckoutData> {
  const maxItemQuantity = deps.maxItemQuantity ?? 20;
  const items = validateItems(input.items, maxItemQuantity);
  const merchant = await deps.repository.findMerchant(input.merchantId);

  if (merchant === null) {
    throw new DomainError("MERCHANT_NOT_FOUND", "商家不存在", 404);
  }

  const address = await deps.repository.findAddress(
    customerId,
    input.addressId,
  );

  if (address === null) {
    throw new DomainError("ADDRESS_NOT_FOUND", "收货地址不存在", 404);
  }

  const delivery = resolveDelivery(merchant, address, input.deliveryMethod);
  const skus = await deps.repository.findSkus(
    input.merchantId,
    items.map((item) => item.skuId),
  );
  const checkoutItems = resolveItems(items, skus);
  const subtotalCents = checkoutItems.reduce(
    (sum, item) => sum + item.lineTotalCents,
    0,
  );

  if (subtotalCents < merchant.minOrderCents) {
    throw new DomainError(
      "MIN_ORDER_NOT_MET",
      `未达到起送价 ¥${(merchant.minOrderCents / 100).toFixed(2)}`,
      400,
    );
  }

  const now = currentTime(deps);
  const etaMinAt = new Date(
    now.getTime() + merchant.prepMinutes * 60 * 1000,
  );
  const etaMaxAt = new Date(
    etaMinAt.getTime() + (deps.deliveryBufferMinutes ?? 15) * 60 * 1000,
  );
  const paymentExpiresAt = new Date(
    now.getTime() + (deps.paymentExpiryMinutes ?? 15) * 60 * 1000,
  );
  const packFeeCents = merchant.packFeeCents;
  const deliveryFeeCents = 0;
  const discountCents = 0;
  const totalCents =
    subtotalCents + packFeeCents + deliveryFeeCents - discountCents;

  return {
    merchant,
    address,
    items: checkoutItems,
    deliveryMethod: delivery.deliveryMethod,
    deliveryProvider: delivery.deliveryProvider,
    deliveryMethods: delivery.deliveryMethods,
    subtotalCents,
    packFeeCents,
    deliveryFeeCents,
    discountCents,
    totalCents,
    etaMinAt,
    etaMaxAt,
    paymentExpiresAt,
  };
}

export async function previewOrder(
  customerId: string,
  input: Pick<
    OrderCreateInput,
    "merchantId" | "addressId" | "deliveryMethod" | "items"
  >,
  deps: OrderServiceDependencies,
): Promise<OrderPreview> {
  const checkout = await buildCheckout(customerId, input, deps);

  return {
    merchant: {
      merchantId: checkout.merchant.merchantId,
      name: checkout.merchant.name,
      pickupPointId: checkout.merchant.pickupPointId,
      prepMinutes: checkout.merchant.prepMinutes,
      minOrderCents: checkout.merchant.minOrderCents,
      packFeeCents: checkout.merchant.packFeeCents,
      supportsSelfDelivery: checkout.merchant.supportsSelfDelivery,
      supportsPlatformDelivery: checkout.merchant.supportsPlatformDelivery,
    },
    address: toPublicAddress(checkout.address),
    items: checkout.items,
    deliveryMethod: checkout.deliveryMethod,
    deliveryProvider: checkout.deliveryProvider,
    deliveryMethods: checkout.deliveryMethods,
    subtotalCents: checkout.subtotalCents,
    packFeeCents: checkout.packFeeCents,
    deliveryFeeCents: checkout.deliveryFeeCents,
    discountCents: checkout.discountCents,
    totalCents: checkout.totalCents,
    etaMinAt: checkout.etaMinAt,
    etaMaxAt: checkout.etaMaxAt,
  };
}

function createOrderNo(now: Date): string {
  const stamp = now
    .toISOString()
    .replace(/\D/g, "")
    .slice(0, 14);
  const suffix = randomBytes(3).toString("hex").toUpperCase();

  return `M${stamp}${suffix}`;
}

export async function createOrder(
  customerId: string,
  input: OrderCreateInput,
  deps: OrderServiceDependencies,
): Promise<PublicOrder> {
  const existing = await deps.repository.findExistingOrder(
    customerId,
    input.clientRequestId,
  );

  if (existing !== null) {
    return toPublicOrder(existing);
  }

  const checkout = await buildCheckout(customerId, input, deps);
  const now = currentTime(deps);
  const remark = (input.remark ?? "").trim().slice(0, 200);
  const order = await deps.repository.createOrder({
    orderNo: createOrderNo(now),
    clientRequestId: input.clientRequestId,
    customerId,
    merchant: {
      merchantId: checkout.merchant.merchantId,
      name: checkout.merchant.name,
      pickupPointId: checkout.merchant.pickupPointId,
      prepMinutes: checkout.merchant.prepMinutes,
      minOrderCents: checkout.merchant.minOrderCents,
      packFeeCents: checkout.merchant.packFeeCents,
      supportsSelfDelivery: checkout.merchant.supportsSelfDelivery,
      supportsPlatformDelivery: checkout.merchant.supportsPlatformDelivery,
    },
    address: checkout.address,
    deliveryMethod: checkout.deliveryMethod,
    deliveryProvider: checkout.deliveryProvider,
    subtotalCents: checkout.subtotalCents,
    packFeeCents: checkout.packFeeCents,
    deliveryFeeCents: checkout.deliveryFeeCents,
    discountCents: checkout.discountCents,
    totalCents: checkout.totalCents,
    remark,
    etaMinAt: checkout.etaMinAt,
    etaMaxAt: checkout.etaMaxAt,
    paymentExpiresAt: checkout.paymentExpiresAt,
    items: checkout.items.map((item) => ({
      skuId: item.skuId,
      productId: item.productId,
      productName: item.productName,
      skuName: item.skuName,
      unitPriceCents: item.unitPriceCents,
      quantity: item.quantity,
      lineTotalCents: item.lineTotalCents,
      unlimitedStock: item.unlimitedStock,
    })),
  });

  return toPublicOrder(order);
}

export async function getOrder(
  customerId: string,
  orderId: string,
  deps: OrderServiceDependencies,
): Promise<PublicOrder> {
  const order = await deps.repository.findOrder(customerId, orderId);

  if (order === null) {
    throw new DomainError("ORDER_NOT_FOUND", "订单不存在", 404);
  }

  return toPublicOrder(order);
}

export async function listOrders(
  customerId: string,
  deps: OrderServiceDependencies,
): Promise<PublicOrder[]> {
  const orders = await deps.repository.listOrders(customerId);
  return orders.map(toPublicOrder);
}

export async function cancelOrder(
  customerId: string,
  orderId: string,
  input: { reason?: string },
  deps: OrderServiceDependencies,
): Promise<{ order: PublicOrder; refundAmountCents: number }> {
  const existing = await deps.repository.findOrder(customerId, orderId);

  if (existing === null) {
    throw new DomainError("ORDER_NOT_FOUND", "订单不存在", 404);
  }

  if (existing.status === "cancelled") {
    return { order: toPublicOrder(existing), refundAmountCents: 0 };
  }

  // 待支付：释放库存预留，无退款。
  if (existing.status !== "pending_acceptance") {
    const order = await deps.repository.cancelPendingOrder(customerId, orderId);
    return { order: toPublicOrder(order), refundAmountCents: 0 };
  }

  // 已支付未接单：商家接单前可取消并全额退款，同时回补已消耗库存。
  const trimmed = input.reason?.trim();
  const reasonText =
    trimmed !== undefined && trimmed.length > 0 ? trimmed : "用户主动取消";

  const result = await deps.repository.cancelPaidOrderByCustomer({
    customerId,
    orderId,
    reason: reasonText,
    now: currentTime(deps),
  });

  return {
    order: toPublicOrder(result.order),
    refundAmountCents: result.refundAmountCents,
  };
}

export interface MerchantOrderView extends PublicOrder {
  readonly acceptExpiresAt: string | null;
}

function toMerchantOrderView(order: OrderRecord): MerchantOrderView {
  const base = toPublicOrder(order);

  return {
    ...base,
    address: { ...base.address, room: "***" },
    acceptExpiresAt: order.acceptExpiresAt?.toISOString() ?? null,
  };
}

async function notifyOrderParties(
  order: OrderRecord,
  templateKey: string,
  deps: OrderServiceDependencies,
): Promise<void> {
  const staffUserIds = await deps.repository.listMerchantStaffUserIds(
    order.merchantId,
  );

  await notifyInApp({
    targets: [
      { userId: order.customerId, role: "customer" },
      ...staffUserIds.map((userId) => ({ userId, role: "merchant" as const })),
    ],
    templateKey,
    dedupeKey: `${templateKey}:${order.id}`,
    payload: {
      orderId: order.id,
      orderNo: order.orderNo,
      merchantName: order.merchantSnapshot.name,
      status: order.status,
    },
  });
}

export async function confirmPaymentSuccess(
  orderId: string,
  input: {
    paidAt: Date;
    acceptTimeoutMinutes: number;
    providerTransactionId: string | null;
  },
  deps: OrderServiceDependencies,
): Promise<{ kind: PaymentConfirmKind; order: PublicOrder }> {
  const acceptExpiresAt = new Date(
    input.paidAt.getTime() + input.acceptTimeoutMinutes * 60 * 1000,
  );
  const result = await deps.repository.confirmPaymentSuccess({
    orderId,
    paidAt: input.paidAt,
    acceptExpiresAt,
    providerTransactionId: input.providerTransactionId,
  });

  if (result.kind === "advanced") {
    await notifyOrderParties(result.order, "order_paid", deps);
  }

  return { kind: result.kind, order: toPublicOrder(result.order) };
}

export async function acceptMerchantOrder(
  merchantId: string,
  orderId: string,
  deps: OrderServiceDependencies,
): Promise<PublicOrder> {
  const order = await deps.repository.acceptMerchantOrder({
    merchantId,
    orderId,
    now: currentTime(deps),
  });

  await notifyInApp({
    targets: [{ userId: order.customerId, role: "customer" }],
    templateKey: "order_accepted",
    dedupeKey: `order_accepted:${order.id}`,
    payload: { orderId: order.id, orderNo: order.orderNo },
  });

  return toPublicOrder(order);
}

export async function rejectMerchantOrder(
  merchantId: string,
  orderId: string,
  reason: string,
  deps: OrderServiceDependencies,
): Promise<{ order: PublicOrder; refundAmountCents: number }> {
  const result = await deps.repository.rejectMerchantOrder({
    merchantId,
    orderId,
    reason,
    now: currentTime(deps),
  });

  await notifyInApp({
    targets: [{ userId: result.order.customerId, role: "customer" }],
    templateKey: "order_rejected",
    dedupeKey: `order_rejected:${result.order.id}`,
    payload: {
      orderId: result.order.id,
      orderNo: result.order.orderNo,
      reason,
    },
  });

  return {
    order: toPublicOrder(result.order),
    refundAmountCents: result.refundAmountCents,
  };
}

export async function listMerchantOrders(
  merchantId: string,
  status: OrderStatus | null,
  deps: OrderServiceDependencies,
): Promise<MerchantOrderView[]> {
  const orders = await deps.repository.listMerchantOrders(merchantId, status);
  return orders.map(toMerchantOrderView);
}

export async function getMerchantOrder(
  merchantId: string,
  orderId: string,
  deps: OrderServiceDependencies,
): Promise<MerchantOrderView> {
  const order = await deps.repository.getMerchantOrder(merchantId, orderId);

  if (order === null) {
    throw new DomainError("ORDER_NOT_FOUND", "订单不存在", 404);
  }

  return toMerchantOrderView(order);
}

export async function countMerchantPendingAcceptance(
  merchantId: string,
  deps: OrderServiceDependencies,
): Promise<number> {
  return deps.repository.countMerchantPendingAcceptance(merchantId);
}

export async function getMerchantDailyStats(
  merchantId: string,
  deps: OrderServiceDependencies,
): Promise<MerchantDailyStats> {
  return deps.repository.getMerchantDailyStats(merchantId);
}

export async function getOrderPaymentContext(
  orderId: string,
  deps: OrderServiceDependencies,
): Promise<OrderPaymentContext> {
  const context = await deps.repository.getPaymentContext(orderId);

  if (context === null) {
    throw new DomainError("ORDER_NOT_FOUND", "订单不存在", 404);
  }

  return context;
}

export async function markOrderRefunded(
  orderId: string,
  amountCents: number,
  deps: OrderServiceDependencies,
): Promise<void> {
  await deps.repository.markRefunded(orderId, amountCents);
}

export async function expirePendingPayments(
  deps: OrderServiceDependencies,
  limit = 100,
): Promise<PublicOrder[]> {
  const orders = await deps.repository.expirePendingPayments(
    currentTime(deps),
    limit,
  );

  for (const order of orders) {
    await notifyInApp({
      targets: [{ userId: order.customerId, role: "customer" }],
      templateKey: "order_payment_timeout",
      dedupeKey: `order_payment_timeout:${order.id}`,
      payload: { orderId: order.id, orderNo: order.orderNo },
    });
  }

  return orders.map(toPublicOrder);
}

export async function getDeliveryContext(
  orderId: string,
  deps: OrderServiceDependencies,
): Promise<OrderDeliveryContext> {
  const context = await deps.repository.getDeliveryContext(orderId);

  if (context === null) {
    throw new DomainError("ORDER_NOT_FOUND", "订单不存在", 404);
  }

  return context;
}

export async function getDeliveryContexts(
  orderIds: readonly string[],
  deps: OrderServiceDependencies,
): Promise<OrderDeliveryContext[]> {
  return deps.repository.getDeliveryContexts(orderIds);
}

export async function markOrderReady(
  merchantId: string,
  orderId: string,
  deps: OrderServiceDependencies,
): Promise<PublicOrder> {
  const order = await deps.repository.getMerchantOrder(merchantId, orderId);

  if (order === null) {
    throw new DomainError("ORDER_NOT_FOUND", "订单不存在", 404);
  }

  assertOrderTransition(order.status, "merchant_ready", "merchant");

  const now = currentTime(deps);
  const applied = await deps.repository.transitionOrder({
    orderId,
    expectedStatus: "preparing",
    nextStatus: "ready",
    actorType: "merchant",
    actorId: merchantId,
    reasonCode: "merchant_ready",
    set: { readyAt: now },
  });

  if (!applied) {
    throw new DomainError("STATE_CONFLICT", "订单状态已变化", 409);
  }

  await notifyInApp({
    targets: [{ userId: order.customerId, role: "customer" }],
    templateKey: "order_ready",
    dedupeKey: `order_ready:${orderId}`,
    payload: { orderId, orderNo: order.orderNo },
  });

  const updated = await deps.repository.getMerchantOrder(merchantId, orderId);
  return toPublicOrder(updated ?? order);
}

export async function transitionOrderToDelivering(
  orderId: string,
  actorType: OrderActorType,
  actorId: string | null,
  deps: OrderServiceDependencies,
): Promise<void> {
  const applied = await deps.repository.transitionOrder({
    orderId,
    expectedStatus: "ready",
    nextStatus: "delivering",
    actorType,
    actorId,
    reasonCode: actorType === "courier" ? "courier_pickup" : "merchant_start_delivery",
    set: { deliveringAt: currentTime(deps) },
  });

  if (!applied) {
    throw new DomainError("STATE_CONFLICT", "订单状态已变化", 409);
  }
}

export async function transitionOrderToCompleted(
  orderId: string,
  actorType: OrderActorType,
  actorId: string | null,
  deps: OrderServiceDependencies,
): Promise<void> {
  const context = await deps.repository.getPaymentContext(orderId);
  const applied = await deps.repository.transitionOrder({
    orderId,
    expectedStatus: "delivering",
    nextStatus: "completed",
    actorType,
    actorId,
    reasonCode: "deliver_complete",
    set: { completedAt: currentTime(deps) },
  });

  if (!applied) {
    throw new DomainError("STATE_CONFLICT", "订单状态已变化", 409);
  }

  if (context !== null) {
    await notifyInApp({
      targets: [{ userId: context.customerId, role: "customer" }],
      templateKey: "order_completed",
      dedupeKey: `order_completed:${orderId}`,
      payload: { orderId },
    });
  }
}

export async function expireAcceptances(
  deps: OrderServiceDependencies,
  limit = 100,
): Promise<MerchantRefundIntent[]> {
  const intents = await deps.repository.expireAcceptances(
    currentTime(deps),
    limit,
  );

  for (const intent of intents) {
    const context = await deps.repository.getPaymentContext(intent.orderId);

    if (context !== null) {
      await notifyInApp({
        targets: [{ userId: context.customerId, role: "customer" }],
        templateKey: "order_accept_timeout",
        dedupeKey: `order_accept_timeout:${intent.orderId}`,
        payload: { orderId: intent.orderId },
      });
    }
  }

  return intents;
}

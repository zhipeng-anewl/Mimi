import { randomUUID } from "node:crypto";

import { describe, expect, it } from "vitest";

import type { OrderStatus } from "@/lib/db/schema/enums";
import type {
  OrderAddressContext,
  OrderMerchantContext,
  OrderRecord,
  OrderRepository,
  OrderSkuRecord,
} from "@/lib/modules/orders/types";
import {
  cancelOrder,
  createOrder,
  previewOrder,
} from "@/lib/modules/orders/service";
import { DomainError } from "@/lib/shared/errors";

class MemoryOrderRepository implements OrderRepository {
  private readonly orders = new Map<string, OrderRecord>();
  private readonly clientRequests = new Map<string, string>();
  private readonly reservations = new Map<string, { skuId: string; quantity: number }[]>();

  constructor(
    private readonly merchant: OrderMerchantContext,
    private readonly address: OrderAddressContext,
    private readonly skus: OrderSkuRecord[],
  ) {}

  async findMerchant(): Promise<OrderMerchantContext | null> {
    return this.merchant;
  }

  async findAddress(): Promise<OrderAddressContext | null> {
    return this.address;
  }

  async findSkus(_merchantId: string, skuIds: readonly string[]): Promise<OrderSkuRecord[]> {
    return this.skus.filter((sku) => skuIds.includes(sku.id));
  }

  async findExistingOrder(customerId: string, clientRequestId: string): Promise<OrderRecord | null> {
    const orderId = this.clientRequests.get(`${customerId}:${clientRequestId}`);
    return orderId === undefined ? null : (this.orders.get(orderId) ?? null);
  }

  async createOrder(input: Parameters<OrderRepository["createOrder"]>[0]): Promise<OrderRecord> {
    const orderId = randomUUID();
    const record: OrderRecord = {
      id: orderId,
      orderNo: input.orderNo,
      customerId: input.customerId,
      merchantId: input.merchant.merchantId,
      status: "pending_payment",
      paymentStatus: "unpaid",
      deliveryMethod: input.deliveryMethod,
      deliveryProvider: input.deliveryProvider,
      subtotalCents: input.subtotalCents,
      packFeeCents: input.packFeeCents,
      deliveryFeeCents: input.deliveryFeeCents,
      discountCents: input.discountCents,
      totalCents: input.totalCents,
      remark: input.remark,
      addressSnapshot: input.address,
      merchantSnapshot: input.merchant,
      etaMinAt: input.etaMinAt,
      etaMaxAt: input.etaMaxAt,
      paymentExpiresAt: input.paymentExpiresAt,
      acceptExpiresAt: null,
      createdAt: new Date(),
      items: input.items.map((item) => ({
        id: randomUUID(),
        productName: item.productName,
        skuName: item.skuName,
        unitPriceCents: item.unitPriceCents,
        quantity: item.quantity,
        lineTotalCents: item.lineTotalCents,
      })),
    };
    this.orders.set(orderId, record);
    this.clientRequests.set(`${input.customerId}:${input.clientRequestId}`, orderId);
    this.reservations.set(
      orderId,
      input.items
        .filter((item) => !item.unlimitedStock)
        .map((item) => ({ skuId: item.skuId, quantity: item.quantity })),
    );
    return record;
  }

  async findOrder(customerId: string, orderId: string): Promise<OrderRecord | null> {
    const order = this.orders.get(orderId);
    return order !== undefined && order.customerId === customerId ? order : null;
  }

  async listOrders(customerId: string): Promise<OrderRecord[]> {
    return [...this.orders.values()].filter(
      (order) => order.customerId === customerId,
    );
  }

  async cancelPendingOrder(customerId: string, orderId: string): Promise<OrderRecord> {
    const order = await this.findOrder(customerId, orderId);

    if (order === null) {
      throw new DomainError("ORDER_NOT_FOUND", "订单不存在", 404);
    }

    if (order.status === "cancelled") {
      return order;
    }

    if (order.status !== "pending_payment") {
      throw new DomainError("ORDER_CANNOT_CANCEL", "不能取消", 409);
    }

    const cancelled = { ...order, status: "cancelled" as const };
    this.orders.set(orderId, cancelled);
    return cancelled;
  }

  async cancelPaidOrderByCustomer(input: {
    customerId: string;
    orderId: string;
    reason: string;
    now: Date;
  }): Promise<{ order: OrderRecord; refundAmountCents: number }> {
    const order = await this.findOrder(input.customerId, input.orderId);

    if (order === null) {
      throw new DomainError("ORDER_NOT_FOUND", "订单不存在", 404);
    }

    if (order.status === "cancelled") {
      return { order, refundAmountCents: 0 };
    }

    if (order.status !== "pending_acceptance") {
      throw new DomainError("ORDER_CANNOT_CANCEL", "不能取消", 409);
    }

    const cancelled = {
      ...order,
      status: "cancelled" as const,
      cancelledAt: input.now,
    };
    this.orders.set(input.orderId, cancelled);

    return { order: cancelled, refundAmountCents: order.totalCents };
  }

  async getPaymentContext(orderId: string) {
    const order = this.orders.get(orderId);

    if (order === undefined) {
      return null;
    }

    return {
      orderId: order.id,
      orderNo: order.orderNo,
      status: order.status,
      paymentStatus: order.paymentStatus,
      totalCents: order.totalCents,
      refundedCents: 0,
      customerId: order.customerId,
      merchantId: order.merchantId,
      paymentExpiresAt: order.paymentExpiresAt,
      acceptExpiresAt: order.acceptExpiresAt,
    };
  }

  async confirmPaymentSuccess(input: {
    orderId: string;
    paidAt: Date;
    acceptExpiresAt: Date;
    providerTransactionId: string | null;
  }) {
    const order = this.orders.get(input.orderId);

    if (order === undefined) {
      throw new DomainError("ORDER_NOT_FOUND", "订单不存在", 404);
    }

    if (order.status === "pending_payment") {
      const updated = {
        ...order,
        status: "pending_acceptance" as const,
        paymentStatus: "paid" as const,
        acceptExpiresAt: input.acceptExpiresAt,
      };
      this.orders.set(order.id, updated);
      return { kind: "advanced" as const, order: updated };
    }

    if (order.paymentStatus === "paid") {
      return { kind: "duplicate" as const, order };
    }

    return { kind: "late" as const, order };
  }

  async acceptMerchantOrder(input: {
    merchantId: string;
    orderId: string;
    now: Date;
  }) {
    const order = this.orders.get(input.orderId);

    if (order === undefined || order.merchantId !== input.merchantId) {
      throw new DomainError("ORDER_NOT_FOUND", "订单不存在", 404);
    }

    if (order.status !== "pending_acceptance") {
      throw new DomainError("STATE_CONFLICT", "不能接单", 409);
    }

    const updated = {
      ...order,
      status: "preparing" as const,
      acceptedAt: input.now,
    };
    this.orders.set(order.id, updated);
    return updated;
  }

  async rejectMerchantOrder(input: {
    merchantId: string;
    orderId: string;
    reason: string;
    now: Date;
  }) {
    const order = this.orders.get(input.orderId);

    if (order === undefined || order.merchantId !== input.merchantId) {
      throw new DomainError("ORDER_NOT_FOUND", "订单不存在", 404);
    }

    if (order.status !== "pending_acceptance") {
      throw new DomainError("STATE_CONFLICT", "不能拒单", 409);
    }

    const updated = {
      ...order,
      status: "cancelled" as const,
      cancelledAt: input.now,
    };
    this.orders.set(order.id, updated);
    return { order: updated, refundAmountCents: order.totalCents };
  }

  async markRefunded(orderId: string, amountCents: number) {
    const order = this.orders.get(orderId);

    if (order === undefined) {
      throw new DomainError("ORDER_NOT_FOUND", "订单不存在", 404);
    }

    this.orders.set(orderId, {
      ...order,
      paymentStatus: "refunded",
    });
  }

  async listMerchantOrders(merchantId: string, status: OrderStatus | null) {
    return [...this.orders.values()].filter(
      (order) =>
        order.merchantId === merchantId &&
        (status === null || order.status === status),
    );
  }

  async getMerchantOrder(merchantId: string, orderId: string) {
    const order = this.orders.get(orderId);
    return order !== undefined && order.merchantId === merchantId
      ? order
      : null;
  }

  async countMerchantPendingAcceptance(merchantId: string) {
    return [...this.orders.values()].filter(
      (order) =>
        order.merchantId === merchantId &&
        order.status === "pending_acceptance",
    ).length;
  }

  async getMerchantDailyStats(merchantId: string) {
    const now = new Date();
    const startOfDay = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
    ).getTime();
    const todayOrders = [...this.orders.values()].filter(
      (order) =>
        order.merchantId === merchantId &&
        order.createdAt.getTime() >= startOfDay,
    );
    const todayRevenueCents = todayOrders.reduce(
      (sum, order) =>
        order.paymentStatus === "paid" ? sum + order.totalCents : sum,
      0,
    );

    return {
      todayOrderCount: todayOrders.length,
      todayRevenueCents,
    };
  }

  async listMerchantStaffUserIds() {
    return ["merchant-user-1"];
  }

  async expirePendingPayments(now: Date) {
    const expired: OrderRecord[] = [];

    for (const order of this.orders.values()) {
      if (
        order.status === "pending_payment" &&
        order.paymentExpiresAt < now
      ) {
        const updated = { ...order, status: "cancelled" as const };
        this.orders.set(order.id, updated);
        expired.push(updated);
      }
    }

    return expired;
  }

  async getDeliveryContext(orderId: string) {
    const order = this.orders.get(orderId);

    if (order === undefined) {
      return null;
    }

    return {
      orderId: order.id,
      orderNo: order.orderNo,
      status: order.status,
      deliveryMethod: order.deliveryMethod,
      deliveryProvider: order.deliveryProvider,
      deliveryFeeCents: order.deliveryFeeCents,
      merchantId: order.merchantId,
      merchantName: order.merchantSnapshot.name,
      pickupPointId: null,
      buildingId: "building-1",
      buildingName: order.addressSnapshot.buildingName,
      floor: order.addressSnapshot.floor,
      room: order.addressSnapshot.room,
      contactName: order.addressSnapshot.contactName,
      contactPhoneMasked: `*******${order.addressSnapshot.phoneLast4}`,
      remark: order.remark,
    };
  }

  async getDeliveryContexts(orderIds: readonly string[]) {
    const contexts = [];

    for (const orderId of orderIds) {
      const context = await this.getDeliveryContext(orderId);

      if (context !== null) {
        contexts.push(context);
      }
    }

    return contexts;
  }

  async transitionOrder() {
    return true;
  }

  async expireAcceptances(now: Date) {
    const intents: { orderId: string; amountCents: number }[] = [];

    for (const order of this.orders.values()) {
      if (
        order.status === "pending_acceptance" &&
        order.acceptExpiresAt !== null &&
        order.acceptExpiresAt < now
      ) {
        const updated = { ...order, status: "cancelled" as const };
        this.orders.set(order.id, updated);
        intents.push({ orderId: order.id, amountCents: order.totalCents });
      }
    }

    return intents;
  }
}

function createFixture() {
  const merchant: OrderMerchantContext = {
    merchantId: "merchant-1",
    name: "示例档口",
    pickupPointId: null,
    prepMinutes: 15,
    minOrderCents: 1000,
    packFeeCents: 100,
    supportsSelfDelivery: false,
    supportsPlatformDelivery: true,
    status: "active",
    acceptingOrders: true,
  };
  const address: OrderAddressContext = {
    addressId: "address-1",
    buildingId: "building-1",
    buildingName: "4栋",
    floor: 7,
    room: "714",
    contactName: "测试用户",
    phoneCiphertext: "ciphertext",
    phoneIv: "iv",
    piiKeyVersion: 1,
    phoneLast4: "8000",
    downstairsEnabled: true,
    doorEnabled: true,
    status: "active",
    buildingStatus: "active",
  };
  const skus: OrderSkuRecord[] = [
    {
      id: "sku-1",
      productId: "product-1",
      productName: "黄焖鸡米饭",
      productStatus: "active",
      skuName: "小份",
      priceCents: 1500,
      stockQuantity: 20,
      reservedQuantity: 0,
      unlimitedStock: false,
      skuStatus: "active",
    },
    {
      id: "sku-2",
      productId: "product-1",
      productName: "黄焖鸡米饭",
      productStatus: "active",
      skuName: "大份",
      priceCents: 1800,
      stockQuantity: 10,
      reservedQuantity: 0,
      unlimitedStock: false,
      skuStatus: "active",
    },
    {
      id: "sku-3",
      productId: "product-2",
      productName: "小菜",
      productStatus: "active",
      skuName: "默认",
      priceCents: 500,
      stockQuantity: 10,
      reservedQuantity: 0,
      unlimitedStock: false,
      skuStatus: "active",
    },
  ];
  const repository = new MemoryOrderRepository(merchant, address, skus);
  const deps = {
    repository,
    now: () => new Date("2026-11-17T02:00:00.000Z"),
    paymentExpiryMinutes: 15,
    deliveryBufferMinutes: 15,
  };

  return { repository, deps };
}

describe("order service", () => {
  it("previews totals, ETA and available delivery methods", async () => {
    const { deps } = createFixture();
    const preview = await previewOrder(
      "user-1",
      {
        merchantId: "merchant-1",
        addressId: "address-1",
        deliveryMethod: "door",
        items: [{ skuId: "sku-1", quantity: 2 }],
      },
      deps,
    );

    expect(preview.subtotalCents).toBe(3000);
    expect(preview.packFeeCents).toBe(100);
    expect(preview.totalCents).toBe(3100);
    expect(preview.deliveryMethods).toEqual(["downstairs", "door"]);
    expect(preview.address.phoneLast4).toBe("8000");
  });

  it("rejects an order below the minimum amount", async () => {
    const { deps } = createFixture();

    await expect(
      previewOrder(
        "user-1",
        {
          merchantId: "merchant-1",
          addressId: "address-1",
          deliveryMethod: "downstairs",
          items: [{ skuId: "sku-3", quantity: 1 }],
        },
        deps,
      ),
    ).rejects.toBeTruthy();
  });

  it("creates an idempotent pending-payment order", async () => {
    const { deps } = createFixture();
    const input = {
      merchantId: "merchant-1",
      addressId: "address-1",
      deliveryMethod: "downstairs" as const,
      items: [{ skuId: "sku-1", quantity: 2 }],
      remark: "少辣",
      clientRequestId: "request-1",
    };

    const first = await createOrder("user-1", input, deps);
    const second = await createOrder("user-1", input, deps);

    expect(first.id).toBe(second.id);
    expect(first.status).toBe("pending_payment");
    expect(first.totalCents).toBe(3100);
    expect(first.items).toHaveLength(1);
  });

  it("rejects a delivery method not supported by the building", async () => {
    const { deps } = createFixture();
    const repository = deps.repository as unknown as {
      address: OrderAddressContext;
    };
    repository.address = {
      ...repository.address,
      doorEnabled: false,
    };

    await expect(
      previewOrder(
        "user-1",
        {
          merchantId: "merchant-1",
          addressId: "address-1",
          deliveryMethod: "door",
          items: [{ skuId: "sku-1", quantity: 1 }],
        },
        deps,
      ),
    ).rejects.toBeInstanceOf(DomainError);
  });

  it("cancels a pending-payment order", async () => {
    const { deps } = createFixture();
    const order = await createOrder(
      "user-1",
      {
        merchantId: "merchant-1",
        addressId: "address-1",
        deliveryMethod: "downstairs",
        items: [{ skuId: "sku-1", quantity: 2 }],
        clientRequestId: "request-cancel",
      },
      deps,
    );
    const cancelled = await cancelOrder("user-1", order.id, {}, deps);

    expect(cancelled.order.status).toBe("cancelled");
    expect(cancelled.refundAmountCents).toBe(0);
  });

  it("cancels a paid order before the merchant accepts it", async () => {
    const { deps, repository } = createFixture();
    const order = await createOrder(
      "user-1",
      {
        merchantId: "merchant-1",
        addressId: "address-1",
        deliveryMethod: "downstairs",
        items: [{ skuId: "sku-1", quantity: 2 }],
        clientRequestId: "request-cancel-paid",
      },
      deps,
    );

    await repository.confirmPaymentSuccess({
      orderId: order.id,
      paidAt: new Date("2026-11-17T02:00:00.000Z"),
      acceptExpiresAt: new Date("2026-11-17T02:15:00.000Z"),
      providerTransactionId: "transaction-1",
    });

    const cancelled = await cancelOrder(
      "user-1",
      order.id,
      { reason: "临时有事，不吃了" },
      deps,
    );

    expect(cancelled.order.status).toBe("cancelled");
    expect(cancelled.refundAmountCents).toBe(order.totalCents);
  });
});

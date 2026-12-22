import type {
  DeliveryMethod,
  DeliveryProvider,
  OrderActorType,
  OrderPaymentStatus,
  OrderStatus,
} from "@/lib/db/schema/enums";

export interface OrderItemInput {
  readonly skuId: string;
  readonly quantity: number;
}

export interface OrderCreateInput {
  readonly merchantId: string;
  readonly addressId: string;
  readonly deliveryMethod: DeliveryMethod;
  readonly items: readonly OrderItemInput[];
  readonly remark?: string;
  readonly clientRequestId: string;
}

export interface OrderAddressSnapshot {
  readonly addressId: string;
  readonly buildingId: string;
  readonly buildingName: string;
  readonly floor: number;
  readonly room: string;
  readonly contactName: string;
  readonly phoneCiphertext: string;
  readonly phoneIv: string;
  readonly piiKeyVersion: number;
  readonly phoneLast4: string;
  readonly downstairsEnabled: boolean;
  readonly doorEnabled: boolean;
}

export interface OrderMerchantSnapshot {
  readonly merchantId: string;
  readonly name: string;
  readonly pickupPointId: string | null;
  readonly prepMinutes: number;
  readonly minOrderCents: number;
  readonly packFeeCents: number;
  readonly supportsSelfDelivery: boolean;
  readonly supportsPlatformDelivery: boolean;
}

export interface OrderMerchantContext extends OrderMerchantSnapshot {
  readonly status: string;
  readonly acceptingOrders: boolean;
}

export interface OrderAddressContext extends OrderAddressSnapshot {
  readonly status: string;
  readonly buildingStatus: string;
}

export interface OrderSkuRecord {
  readonly id: string;
  readonly productId: string;
  readonly productName: string;
  readonly productStatus: string;
  readonly skuName: string;
  readonly priceCents: number;
  readonly stockQuantity: number;
  readonly reservedQuantity: number;
  readonly unlimitedStock: boolean;
  readonly skuStatus: string;
}

export interface OrderItemView {
  readonly id: string;
  readonly productName: string;
  readonly skuName: string;
  readonly unitPriceCents: number;
  readonly quantity: number;
  readonly lineTotalCents: number;
}

export interface OrderCheckoutItem {
  readonly skuId: string;
  readonly productId: string;
  readonly productName: string;
  readonly skuName: string;
  readonly unitPriceCents: number;
  readonly quantity: number;
  readonly lineTotalCents: number;
  readonly unlimitedStock: boolean;
  readonly availableQuantity: number | null;
}

export interface PublicOrderAddress {
  readonly addressId: string;
  readonly buildingName: string;
  readonly floor: number;
  readonly room: string;
  readonly contactName: string;
  readonly phoneLast4: string;
}

export interface OrderPreview {
  readonly merchant: OrderMerchantSnapshot;
  readonly address: PublicOrderAddress;
  readonly items: readonly OrderCheckoutItem[];
  readonly deliveryMethod: DeliveryMethod;
  readonly deliveryProvider: DeliveryProvider;
  readonly deliveryMethods: readonly DeliveryMethod[];
  readonly subtotalCents: number;
  readonly packFeeCents: number;
  readonly deliveryFeeCents: number;
  readonly discountCents: number;
  readonly totalCents: number;
  readonly etaMinAt: Date;
  readonly etaMaxAt: Date;
}

export interface PublicOrder {
  readonly id: string;
  readonly orderNo: string;
  readonly merchantName: string;
  readonly status: OrderStatus;
  readonly paymentStatus: OrderPaymentStatus;
  readonly deliveryMethod: DeliveryMethod;
  readonly deliveryProvider: DeliveryProvider;
  readonly subtotalCents: number;
  readonly packFeeCents: number;
  readonly deliveryFeeCents: number;
  readonly discountCents: number;
  readonly totalCents: number;
  readonly remark: string;
  readonly address: PublicOrderAddress;
  readonly etaMinAt: string | null;
  readonly etaMaxAt: string | null;
  readonly paymentExpiresAt: string;
  readonly createdAt: string;
  readonly items: readonly OrderItemView[];
}

export interface OrderRecord {
  readonly id: string;
  readonly orderNo: string;
  readonly customerId: string;
  readonly merchantId: string;
  readonly status: OrderStatus;
  readonly paymentStatus: OrderPaymentStatus;
  readonly deliveryMethod: DeliveryMethod;
  readonly deliveryProvider: DeliveryProvider;
  readonly subtotalCents: number;
  readonly packFeeCents: number;
  readonly deliveryFeeCents: number;
  readonly discountCents: number;
  readonly totalCents: number;
  readonly remark: string;
  readonly addressSnapshot: OrderAddressSnapshot;
  readonly merchantSnapshot: OrderMerchantSnapshot;
  readonly etaMinAt: Date | null;
  readonly etaMaxAt: Date | null;
  readonly paymentExpiresAt: Date;
  readonly acceptExpiresAt: Date | null;
  readonly createdAt: Date;
  readonly items: readonly OrderItemView[];
}

export interface OrderPaymentContext {
  readonly orderId: string;
  readonly orderNo: string;
  readonly status: OrderStatus;
  readonly paymentStatus: OrderPaymentStatus;
  readonly totalCents: number;
  readonly refundedCents: number;
  readonly customerId: string;
  readonly merchantId: string;
  readonly paymentExpiresAt: Date;
  readonly acceptExpiresAt: Date | null;
}

export interface OrderDeliveryContext {
  readonly orderId: string;
  readonly orderNo: string;
  readonly status: OrderStatus;
  readonly deliveryMethod: DeliveryMethod;
  readonly deliveryProvider: DeliveryProvider;
  readonly deliveryFeeCents: number;
  readonly merchantId: string;
  readonly merchantName: string;
  readonly pickupPointId: string | null;
  readonly buildingId: string;
  readonly buildingName: string;
  readonly floor: number;
  readonly room: string;
  readonly contactName: string;
  readonly contactPhoneMasked: string;
  readonly remark: string;
}

export interface OrderTransitionInput {
  readonly orderId: string;
  readonly expectedStatus: OrderStatus;
  readonly nextStatus: OrderStatus;
  readonly actorType: OrderActorType;
  readonly actorId: string | null;
  readonly reasonCode: string;
  readonly reasonText?: string;
  readonly set?: {
    readyAt?: Date;
    deliveringAt?: Date;
    completedAt?: Date;
    cancelledAt?: Date;
  };
}

export type PaymentConfirmKind = "advanced" | "late" | "duplicate";

export interface MerchantDailyStats {
  readonly todayOrderCount: number;
  readonly todayRevenueCents: number;
}

export interface PaymentConfirmResult {
  readonly kind: PaymentConfirmKind;
  readonly order: OrderRecord;
}

export interface MerchantRefundIntent {
  readonly orderId: string;
  readonly amountCents: number;
}

export interface OrderRepository {
  findMerchant(merchantId: string): Promise<OrderMerchantContext | null>;
  findAddress(
    customerId: string,
    addressId: string,
  ): Promise<OrderAddressContext | null>;
  findSkus(
    merchantId: string,
    skuIds: readonly string[],
  ): Promise<OrderSkuRecord[]>;
  findExistingOrder(
    customerId: string,
    clientRequestId: string,
  ): Promise<OrderRecord | null>;
  createOrder(input: {
    orderNo: string;
    clientRequestId: string;
    customerId: string;
    merchant: OrderMerchantSnapshot;
    address: OrderAddressSnapshot;
    deliveryMethod: DeliveryMethod;
    deliveryProvider: DeliveryProvider;
    subtotalCents: number;
    packFeeCents: number;
    deliveryFeeCents: number;
    discountCents: number;
    totalCents: number;
    remark: string;
    etaMinAt: Date;
    etaMaxAt: Date;
    paymentExpiresAt: Date;
    items: readonly {
      skuId: string;
      productId: string;
      productName: string;
      skuName: string;
      unitPriceCents: number;
      quantity: number;
      lineTotalCents: number;
      unlimitedStock: boolean;
    }[];
  }): Promise<OrderRecord>;
  findOrder(customerId: string, orderId: string): Promise<OrderRecord | null>;
  listOrders(customerId: string): Promise<OrderRecord[]>;
  cancelPendingOrder(
    customerId: string,
    orderId: string,
  ): Promise<OrderRecord>;
  cancelPaidOrderByCustomer(input: {
    customerId: string;
    orderId: string;
    reason: string;
    now: Date;
  }): Promise<{ order: OrderRecord; refundAmountCents: number }>;
  getPaymentContext(orderId: string): Promise<OrderPaymentContext | null>;
  confirmPaymentSuccess(input: {
    orderId: string;
    paidAt: Date;
    acceptExpiresAt: Date;
    providerTransactionId: string | null;
  }): Promise<PaymentConfirmResult>;
  acceptMerchantOrder(input: {
    merchantId: string;
    orderId: string;
    now: Date;
  }): Promise<OrderRecord>;
  rejectMerchantOrder(input: {
    merchantId: string;
    orderId: string;
    reason: string;
    now: Date;
  }): Promise<{ order: OrderRecord; refundAmountCents: number }>;
  markRefunded(orderId: string, amountCents: number): Promise<void>;
  listMerchantOrders(
    merchantId: string,
    status: OrderStatus | null,
  ): Promise<OrderRecord[]>;
  getMerchantOrder(
    merchantId: string,
    orderId: string,
  ): Promise<OrderRecord | null>;
  countMerchantPendingAcceptance(merchantId: string): Promise<number>;
  getMerchantDailyStats(merchantId: string): Promise<MerchantDailyStats>;
  listMerchantStaffUserIds(merchantId: string): Promise<string[]>;
  expirePendingPayments(now: Date, limit: number): Promise<OrderRecord[]>;
  expireAcceptances(
    now: Date,
    limit: number,
  ): Promise<MerchantRefundIntent[]>;
  getDeliveryContext(orderId: string): Promise<OrderDeliveryContext | null>;
  getDeliveryContexts(
    orderIds: readonly string[],
  ): Promise<OrderDeliveryContext[]>;
  transitionOrder(input: OrderTransitionInput): Promise<boolean>;
}

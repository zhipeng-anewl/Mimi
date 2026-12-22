import type {
  PaymentExceptionStatus,
  PaymentExceptionType,
  PaymentTransactionStatus,
  RefundTransactionStatus,
} from "@/lib/db/schema/enums";

export interface WxPayParams {
  readonly timeStamp: string;
  readonly nonceStr: string;
  readonly package: string;
  readonly signType: "RSA";
  readonly paySign: string;
}

export interface PrepayRequest {
  readonly outTradeNo: string;
  readonly description: string;
  readonly amountCents: number;
  readonly currency: string;
  readonly spMchId: string;
  readonly subMchId: string;
  readonly appId: string;
  readonly payerOpenid: string;
  readonly notifyUrl: string;
  readonly expiresAt: Date;
}

export interface PrepayResult {
  readonly mode: "wechat" | "simulation";
  readonly prepayId: string;
  readonly payParams: WxPayParams | null;
}

export type ProviderTradeState =
  | "SUCCESS"
  | "NOTPAY"
  | "CLOSED"
  | "PAYERROR"
  | "REFUND"
  | "REVOKED";

export interface ProviderPaymentResult {
  readonly outTradeNo: string;
  readonly providerTransactionId: string;
  readonly tradeState: ProviderTradeState;
  readonly amountCents: number;
  readonly currency: string;
  readonly spMchId: string;
  readonly subMchId: string;
  readonly appId: string;
  readonly successTime: Date | null;
}

export interface RefundRequest {
  readonly outTradeNo: string;
  readonly outRefundNo: string;
  readonly refundCents: number;
  readonly totalCents: number;
  readonly currency: string;
  readonly reason: string;
  readonly subMchId: string;
  readonly notifyUrl: string;
}

export interface RefundResult {
  readonly providerRefundId: string | null;
  readonly status: "processing" | "succeeded" | "failed";
  readonly failureCode?: string;
  readonly failureReason?: string;
}

export interface ProviderRefundResult {
  readonly outRefundNo: string;
  readonly providerRefundId: string | null;
  readonly status: "succeeded" | "failed" | "processing";
  readonly amountCents: number;
}

export interface PaymentAdapter {
  readonly mode: "wechat" | "simulation";
  createPrepay(request: PrepayRequest): Promise<PrepayResult>;
  queryPayment(
    outTradeNo: string,
    spMchId: string,
    subMchId: string,
  ): Promise<ProviderPaymentResult | null>;
  refund(request: RefundRequest): Promise<RefundResult>;
  parsePaymentCallback(
    headers: Readonly<Record<string, string>>,
    rawBody: string,
  ): Promise<ProviderPaymentResult>;
  parseRefundCallback(
    headers: Readonly<Record<string, string>>,
    rawBody: string,
  ): Promise<ProviderRefundResult>;
}

export interface PaymentTransactionRecord {
  readonly id: string;
  readonly orderId: string;
  readonly attemptNo: number;
  readonly spMchId: string;
  readonly subMchId: string;
  readonly appId: string;
  readonly outTradeNo: string;
  readonly providerTransactionId: string | null;
  readonly amountCents: number;
  readonly currency: string;
  readonly payerOpenid: string;
  readonly status: PaymentTransactionStatus;
  readonly prepayId: string | null;
  readonly prepayExpiresAt: Date | null;
  readonly paidAt: Date | null;
  readonly createdAt: Date;
}

export interface RefundTransactionRecord {
  readonly id: string;
  readonly orderId: string;
  readonly paymentTransactionId: string;
  readonly outRefundNo: string;
  readonly amountCents: number;
  readonly status: RefundTransactionStatus;
  readonly reasonCode: string;
}

export interface PaymentExceptionRecord {
  readonly id: string;
  readonly orderId: string;
  readonly type: PaymentExceptionType;
  readonly status: PaymentExceptionStatus;
}

export interface PaymentIntentView {
  readonly mode: "wechat" | "simulation";
  readonly paymentId: string;
  readonly outTradeNo: string;
  readonly amountCents: number;
  readonly payParams: WxPayParams | null;
  readonly expiresAt: string;
}

export interface PaymentStatusView {
  readonly orderId: string;
  readonly orderStatus: string;
  readonly paymentStatus: string;
  readonly paidAt: string | null;
  readonly mode: "wechat" | "simulation";
}

export type ApplySuccessOutcome =
  | "advanced"
  | "duplicate"
  | "late_refunding"
  | "mismatch"
  | "ignored"
  | "unknown_payment";

export interface PaymentsRepository {
  findActiveByOrder(orderId: string): Promise<PaymentTransactionRecord | null>;
  findByOutTradeNo(outTradeNo: string): Promise<PaymentTransactionRecord | null>;
  findById(id: string): Promise<PaymentTransactionRecord | null>;
  nextAttemptNo(orderId: string): Promise<number>;
  create(input: {
    orderId: string;
    attemptNo: number;
    spMchId: string;
    subMchId: string;
    appId: string;
    outTradeNo: string;
    amountCents: number;
    currency: string;
    payerOpenid: string;
  }): Promise<PaymentTransactionRecord>;
  attachPrepay(
    id: string,
    input: { prepayId: string; prepayExpiresAt: Date },
  ): Promise<void>;
  markPaid(
    id: string,
    input: {
      providerTransactionId: string;
      paidAt: Date;
      providerStatus: string;
      rawPayloadHash: string | null;
    },
  ): Promise<boolean>;
  close(id: string): Promise<void>;
  listStalePending(before: Date, limit: number): Promise<PaymentTransactionRecord[]>;
  sumActiveRefunds(paymentTransactionId: string): Promise<number>;
  createRefund(input: {
    orderId: string;
    paymentTransactionId: string;
    outRefundNo: string;
    amountCents: number;
    currency: string;
    reasonCode: string;
    reasonText: string | null;
    requestedByType: string;
    requestedById: string | null;
  }): Promise<RefundTransactionRecord>;
  findRefundByOutRefundNo(
    outRefundNo: string,
  ): Promise<RefundTransactionRecord | null>;
  markRefund(
    id: string,
    input: {
      status: RefundTransactionStatus;
      providerRefundId: string | null;
      failureCode: string | null;
      failureReason: string | null;
      succeededAt: Date | null;
    },
  ): Promise<void>;
  findOpenException(
    orderId: string,
    type: PaymentExceptionType,
  ): Promise<PaymentExceptionRecord | null>;
  createException(input: {
    orderId: string;
    paymentTransactionId: string | null;
    type: PaymentExceptionType;
    status: PaymentExceptionStatus;
    detail: Record<string, unknown>;
    autoRefundId: string | null;
  }): Promise<PaymentExceptionRecord>;
}

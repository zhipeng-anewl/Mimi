import { createHash, randomBytes } from "node:crypto";

import { getServerEnv } from "@/lib/env";
import { getConfigService } from "@/lib/modules/config/singleton";
import {
  getMerchantPaymentProfile,
  type MerchantServiceDependencies,
} from "@/lib/modules/merchants/service";
import {
  confirmPaymentSuccess,
  getOrderPaymentContext,
  markOrderRefunded,
  type OrderServiceDependencies,
} from "@/lib/modules/orders/service";
import {
  getUserOpenid,
  type UserAuthDependencies,
} from "@/lib/modules/auth/user-service";
import { DomainError } from "@/lib/shared/errors";

import type { SimulationControl } from "./simulation-adapter";
import type {
  ApplySuccessOutcome,
  PaymentAdapter,
  PaymentIntentView,
  PaymentStatusView,
  PaymentTransactionRecord,
  PaymentsRepository,
  ProviderPaymentResult,
} from "./types";
import { loadWechatPayConfig } from "./wechat-adapter";

export interface PaymentsServiceDependencies {
  readonly repository: PaymentsRepository;
  readonly adapter: PaymentAdapter;
  readonly orderDeps: OrderServiceDependencies;
  readonly merchantDeps: MerchantServiceDependencies;
  readonly userDeps: UserAuthDependencies;
  readonly now?: () => Date;
}

function currentTime(deps: PaymentsServiceDependencies): Date {
  return deps.now?.() ?? new Date();
}

function hashBody(rawBody: string): string {
  return createHash("sha256").update(rawBody, "utf8").digest("hex");
}

interface MerchantPayIdentity {
  readonly spMchId: string;
  readonly subMchId: string;
  readonly appId: string;
  readonly notifyUrl: string;
  readonly refundNotifyUrl: string;
}

async function resolvePayIdentity(
  merchantId: string,
  deps: PaymentsServiceDependencies,
): Promise<MerchantPayIdentity> {
  const profile = await getMerchantPaymentProfile(merchantId, deps.merchantDeps);
  const env = getServerEnv();

  if (deps.adapter.mode === "wechat") {
    if (profile.subMchId === null || profile.subMchStatus !== "active") {
      throw new DomainError(
        "MERCHANT_SUB_MCH_NOT_READY",
        "商家特约商户号未开通，不能发起真实支付",
        503,
      );
    }

    const config = loadWechatPayConfig();

    return {
      spMchId: config.spMchId,
      subMchId: profile.subMchId,
      appId: config.appId,
      notifyUrl: config.notifyUrl,
      refundNotifyUrl: config.refundNotifyUrl,
    };
  }

  return {
    spMchId: env.WECHAT_PAY_SP_MCH_ID ?? "sim_sp_mch",
    subMchId: profile.subMchId ?? "sim_sub_mch",
    appId: env.WECHAT_APP_ID ?? "sim_app",
    notifyUrl: env.WECHAT_PAY_NOTIFY_URL ?? "http://localhost/simulation",
    refundNotifyUrl:
      env.WECHAT_PAY_REFUND_NOTIFY_URL ?? "http://localhost/simulation",
  };
}

export async function createPaymentIntent(
  customerId: string,
  orderId: string,
  deps: PaymentsServiceDependencies,
): Promise<PaymentIntentView> {
  const context = await getOrderPaymentContext(orderId, deps.orderDeps);
  const now = currentTime(deps);

  if (context.customerId !== customerId) {
    throw new DomainError("ORDER_NOT_FOUND", "订单不存在", 404);
  }

  if (context.status !== "pending_payment") {
    throw new DomainError("ORDER_NOT_PAYABLE", "订单当前状态不能支付", 409);
  }

  if (context.paymentExpiresAt <= now) {
    throw new DomainError("ORDER_PAYMENT_EXPIRED", "订单支付已超时", 409);
  }

  const identity = await resolvePayIdentity(context.merchantId, deps);
  const existing = await deps.repository.findActiveByOrder(orderId);

  if (existing !== null && existing.status === "paid") {
    throw new DomainError("ORDER_ALREADY_PAID", "订单已支付", 409);
  }

  let payment: PaymentTransactionRecord;

  if (
    existing !== null &&
    existing.prepayExpiresAt !== null &&
    existing.prepayExpiresAt > now
  ) {
    payment = existing;
  } else {
    if (existing !== null) {
      await deps.repository.close(existing.id);
    }

    const attemptNo = await deps.repository.nextAttemptNo(orderId);
    const payerOpenid =
      deps.adapter.mode === "wechat"
        ? await getUserOpenid(customerId, deps.userDeps)
        : `sim_${customerId}`;

    if (payerOpenid === null) {
      throw new DomainError(
        "WECHAT_OPENID_MISSING",
        "缺少微信支付用户标识，请重新登录",
        409,
      );
    }

    payment = await deps.repository.create({
      orderId,
      attemptNo,
      spMchId: identity.spMchId,
      subMchId: identity.subMchId,
      appId: identity.appId,
      outTradeNo: `${context.orderNo}-${attemptNo}`,
      amountCents: context.totalCents,
      currency: "CNY",
      payerOpenid,
    });
  }

  const prepay = await deps.adapter.createPrepay({
    outTradeNo: payment.outTradeNo,
    description: `Mimi 订单 ${context.orderNo}`,
    amountCents: payment.amountCents,
    currency: payment.currency,
    spMchId: identity.spMchId,
    subMchId: identity.subMchId,
    appId: identity.appId,
    payerOpenid: payment.payerOpenid,
    notifyUrl: identity.notifyUrl,
    expiresAt: context.paymentExpiresAt,
  });

  await deps.repository.attachPrepay(payment.id, {
    prepayId: prepay.prepayId,
    prepayExpiresAt: context.paymentExpiresAt,
  });

  return {
    mode: deps.adapter.mode,
    paymentId: payment.id,
    outTradeNo: payment.outTradeNo,
    amountCents: payment.amountCents,
    payParams: prepay.payParams,
    expiresAt: context.paymentExpiresAt.toISOString(),
  };
}

async function issueRefund(
  payment: PaymentTransactionRecord,
  amountCents: number,
  reasonCode: string,
  reasonText: string | null,
  actorType: string,
  actorId: string | null,
  deps: PaymentsServiceDependencies,
): Promise<{ refundId: string; status: string }> {
  const activeRefunds = await deps.repository.sumActiveRefunds(payment.id);

  if (activeRefunds + amountCents > payment.amountCents) {
    throw new DomainError(
      "REFUND_AMOUNT_EXCEEDED",
      "退款金额超过可退金额",
      409,
    );
  }

  const identity = await resolvePayIdentity(
    (await getOrderPaymentContext(payment.orderId, deps.orderDeps)).merchantId,
    deps,
  );
  const outRefundNo = `R${Date.now().toString(36)}${randomBytes(4).toString("hex")}`;
  const refund = await deps.repository.createRefund({
    orderId: payment.orderId,
    paymentTransactionId: payment.id,
    outRefundNo,
    amountCents,
    currency: payment.currency,
    reasonCode,
    reasonText,
    requestedByType: actorType,
    requestedById: actorId,
  });

  const result = await deps.adapter.refund({
    outTradeNo: payment.outTradeNo,
    outRefundNo,
    refundCents: amountCents,
    totalCents: payment.amountCents,
    currency: payment.currency,
    reason: reasonText ?? reasonCode,
    subMchId: identity.subMchId,
    notifyUrl: identity.refundNotifyUrl,
  });

  if (result.status === "succeeded") {
    await deps.repository.markRefund(refund.id, {
      status: "succeeded",
      providerRefundId: result.providerRefundId,
      failureCode: null,
      failureReason: null,
      succeededAt: currentTime(deps),
    });
    await markOrderRefunded(payment.orderId, amountCents, deps.orderDeps);
  } else if (result.status === "processing") {
    await deps.repository.markRefund(refund.id, {
      status: "processing",
      providerRefundId: result.providerRefundId,
      failureCode: null,
      failureReason: null,
      succeededAt: null,
    });
  } else {
    await deps.repository.markRefund(refund.id, {
      status: "failed",
      providerRefundId: result.providerRefundId,
      failureCode: result.failureCode ?? "UNKNOWN",
      failureReason: result.failureReason ?? null,
      succeededAt: null,
    });
  }

  return { refundId: refund.id, status: result.status };
}

export async function applyProviderSuccess(
  result: ProviderPaymentResult,
  rawPayloadHash: string | null,
  deps: PaymentsServiceDependencies,
): Promise<ApplySuccessOutcome> {
  const payment = await deps.repository.findByOutTradeNo(result.outTradeNo);

  if (payment === null) {
    return "unknown_payment";
  }

  const mismatch =
    result.amountCents !== payment.amountCents ||
    result.currency !== payment.currency ||
    result.spMchId !== payment.spMchId ||
    result.subMchId !== payment.subMchId ||
    result.appId !== payment.appId;

  if (mismatch) {
    const existing = await deps.repository.findOpenException(
      payment.orderId,
      "amount_mismatch",
    );

    if (existing === null) {
      await deps.repository.createException({
        orderId: payment.orderId,
        paymentTransactionId: payment.id,
        type: "amount_mismatch",
        status: "open",
        detail: {
          expected: {
            amountCents: payment.amountCents,
            currency: payment.currency,
            spMchId: payment.spMchId,
            subMchId: payment.subMchId,
            appId: payment.appId,
          },
          received: {
            amountCents: result.amountCents,
            currency: result.currency,
            spMchId: result.spMchId,
            subMchId: result.subMchId,
            appId: result.appId,
          },
        },
        autoRefundId: null,
      });
    }

    return "mismatch";
  }

  if (result.tradeState !== "SUCCESS") {
    if (result.tradeState === "CLOSED" || result.tradeState === "REVOKED") {
      await deps.repository.close(payment.id);
    }

    return "ignored";
  }

  const marked = await deps.repository.markPaid(payment.id, {
    providerTransactionId: result.providerTransactionId,
    paidAt: result.successTime ?? currentTime(deps),
    providerStatus: result.tradeState,
    rawPayloadHash,
  });

  if (!marked) {
    return "duplicate";
  }

  const acceptTimeoutMinutes = await getConfigService().get(
    "merchant.accept_timeout_minutes",
  );
  const confirmed = await confirmPaymentSuccess(
    payment.orderId,
    {
      paidAt: result.successTime ?? currentTime(deps),
      acceptTimeoutMinutes,
      providerTransactionId: result.providerTransactionId,
    },
    deps.orderDeps,
  );

  if (confirmed.kind === "advanced") {
    return "advanced";
  }

  if (confirmed.kind === "duplicate") {
    return "duplicate";
  }

  const existing = await deps.repository.findOpenException(
    payment.orderId,
    "late_payment",
  );

  if (existing !== null) {
    return "late_refunding";
  }

  const refund = await issueRefund(
    payment,
    payment.amountCents,
    "late_payment",
    "订单已取消或完成后的迟到支付，自动原路退款",
    "system",
    null,
    deps,
  );

  await deps.repository.createException({
    orderId: payment.orderId,
    paymentTransactionId: payment.id,
    type: "late_payment",
    status: refund.status === "succeeded" ? "resolved" : "auto_refunding",
    detail: {
      orderStatus: confirmed.order.status,
      providerTransactionId: result.providerTransactionId,
    },
    autoRefundId: refund.refundId,
  });

  return "late_refunding";
}

export async function handlePaymentCallback(
  headers: Readonly<Record<string, string>>,
  rawBody: string,
  deps: PaymentsServiceDependencies,
): Promise<ApplySuccessOutcome> {
  const result = await deps.adapter.parsePaymentCallback(headers, rawBody);

  return applyProviderSuccess(result, hashBody(rawBody), deps);
}

export async function handleRefundCallback(
  headers: Readonly<Record<string, string>>,
  rawBody: string,
  deps: PaymentsServiceDependencies,
): Promise<{ handled: boolean }> {
  const parsed = await deps.adapter.parseRefundCallback(headers, rawBody);
  const refund = await deps.repository.findRefundByOutRefundNo(
    parsed.outRefundNo,
  );

  if (refund === null) {
    return { handled: false };
  }

  if (parsed.amountCents !== refund.amountCents) {
    const existing = await deps.repository.findOpenException(
      refund.orderId,
      "refund_mismatch",
    );

    if (existing === null) {
      await deps.repository.createException({
        orderId: refund.orderId,
        paymentTransactionId: refund.paymentTransactionId,
        type: "refund_mismatch",
        status: "open",
        detail: {
          outRefundNo: refund.outRefundNo,
          expectedCents: refund.amountCents,
          receivedCents: parsed.amountCents,
        },
        autoRefundId: null,
      });
    }

    return { handled: true };
  }

  if (parsed.status === "succeeded" && refund.status !== "succeeded") {
    await deps.repository.markRefund(refund.id, {
      status: "succeeded",
      providerRefundId: parsed.providerRefundId,
      failureCode: null,
      failureReason: null,
      succeededAt: currentTime(deps),
    });
    await markOrderRefunded(refund.orderId, refund.amountCents, deps.orderDeps);
  } else if (parsed.status === "failed" && refund.status !== "failed") {
    await deps.repository.markRefund(refund.id, {
      status: "failed",
      providerRefundId: parsed.providerRefundId,
      failureCode: "PROVIDER_FAILED",
      failureReason: null,
      succeededAt: null,
    });
  }

  return { handled: true };
}

export async function simulatePaymentSuccess(
  paymentId: string,
  customerId: string,
  deps: PaymentsServiceDependencies,
): Promise<ApplySuccessOutcome> {
  if (deps.adapter.mode !== "simulation") {
    throw new DomainError("NOT_FOUND", "资源不存在", 404);
  }

  const payment = await deps.repository.findById(paymentId);

  if (payment === null) {
    throw new DomainError("NOT_FOUND", "支付单不存在", 404);
  }

  const context = await getOrderPaymentContext(payment.orderId, deps.orderDeps);

  if (context.customerId !== customerId) {
    throw new DomainError("NOT_FOUND", "支付单不存在", 404);
  }

  if (payment.status !== "created" && payment.status !== "pending") {
    throw new DomainError("STATE_CONFLICT", "支付单当前状态不能模拟支付", 409);
  }

  const control = deps.adapter as PaymentAdapter & SimulationControl;
  const paidAt = currentTime(deps);

  control.markPaid({
    outTradeNo: payment.outTradeNo,
    amountCents: payment.amountCents,
    currency: payment.currency,
    spMchId: payment.spMchId,
    subMchId: payment.subMchId,
    appId: payment.appId,
    providerTransactionId: `sim_txn_${payment.id}`,
    paidAt,
  });

  const result = await deps.adapter.queryPayment(
    payment.outTradeNo,
    payment.spMchId,
    payment.subMchId,
  );

  if (result === null || result.tradeState !== "SUCCESS") {
    throw new DomainError("SIMULATION_FAILED", "模拟支付失败", 500);
  }

  return applyProviderSuccess(result, null, deps);
}

export async function getPaymentStatus(
  customerId: string,
  orderId: string,
  deps: PaymentsServiceDependencies,
): Promise<PaymentStatusView> {
  const context = await getOrderPaymentContext(orderId, deps.orderDeps);

  if (context.customerId !== customerId) {
    throw new DomainError("ORDER_NOT_FOUND", "订单不存在", 404);
  }

  const payment = await deps.repository.findActiveByOrder(orderId);

  return {
    orderId,
    orderStatus: context.status,
    paymentStatus: context.paymentStatus,
    paidAt: payment?.paidAt?.toISOString() ?? null,
    mode: deps.adapter.mode,
  };
}

export async function refundOrder(
  orderId: string,
  input: {
    reasonCode: string;
    reasonText: string | null;
    actorType: string;
    actorId: string | null;
  },
  deps: PaymentsServiceDependencies,
): Promise<{ refundId: string; status: string } | null> {
  const context = await getOrderPaymentContext(orderId, deps.orderDeps);
  const amountCents = context.totalCents - context.refundedCents;

  if (amountCents <= 0) {
    return null;
  }

  const payment = await deps.repository.findActiveByOrder(orderId);

  if (payment === null || payment.status !== "paid") {
    throw new DomainError("NO_PAID_PAYMENT", "订单没有可退款的支付记录", 409);
  }

  return issueRefund(
    payment,
    amountCents,
    input.reasonCode,
    input.reasonText,
    input.actorType,
    input.actorId,
    deps,
  );
}

export async function reconcilePayments(
  deps: PaymentsServiceDependencies,
  limit = 50,
): Promise<{ checked: number; advanced: number }> {
  const before = new Date(currentTime(deps).getTime() - 2 * 60 * 1000);
  const stale = await deps.repository.listStalePending(before, limit);
  let advanced = 0;

  for (const payment of stale) {
    const result = await deps.adapter.queryPayment(
      payment.outTradeNo,
      payment.spMchId,
      payment.subMchId,
    );

    if (result === null) {
      continue;
    }

    const outcome = await applyProviderSuccess(result, null, deps);

    if (outcome === "advanced") {
      advanced += 1;
    }
  }

  return { checked: stale.length, advanced };
}

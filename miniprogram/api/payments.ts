import { request } from "../utils/request";

export interface WxPayParams {
  timeStamp: string;
  nonceStr: string;
  package: string;
  signType: "RSA";
  paySign: string;
}

export interface PaymentIntent {
  mode: "wechat" | "simulation";
  paymentId: string;
  outTradeNo: string;
  amountCents: number;
  payParams: WxPayParams | null;
  expiresAt: string;
}

export interface PaymentStatus {
  orderId: string;
  orderStatus: string;
  paymentStatus: string;
  paidAt: string | null;
  mode: "wechat" | "simulation";
}

export async function createPaymentIntent(
  token: string,
  orderId: string,
): Promise<PaymentIntent> {
  const result = await request<{ intent: PaymentIntent }>({
    path: `/api/v1/orders/${orderId}/payment-intents`,
    method: "POST",
    token,
  });

  return result.intent;
}

export async function fetchPaymentStatus(
  token: string,
  orderId: string,
): Promise<PaymentStatus> {
  const result = await request<{ status: PaymentStatus }>({
    path: `/api/v1/orders/${orderId}/payment-status`,
    token,
  });

  return result.status;
}

export async function simulatePayment(
  token: string,
  paymentId: string,
): Promise<string> {
  const result = await request<{ outcome: string }>({
    path: `/api/v1/dev/payments/${paymentId}/simulate`,
    method: "POST",
    token,
  });

  return result.outcome;
}

export function requestWxPayment(params: WxPayParams): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    wx.requestPayment({
      timeStamp: params.timeStamp,
      nonceStr: params.nonceStr,
      package: params.package,
      signType: params.signType,
      paySign: params.paySign,
      success: () => resolve(),
      fail: (error) => reject(new Error(error.errMsg)),
    });
  });
}

export async function waitForPayment(
  token: string,
  orderId: string,
  timeoutMs = 20_000,
): Promise<PaymentStatus> {
  const deadline = Date.now() + timeoutMs;
  let last: PaymentStatus | null = null;

  while (Date.now() < deadline) {
    last = await fetchPaymentStatus(token, orderId);

    if (last.paymentStatus === "paid" || last.orderStatus !== "pending_payment") {
      return last;
    }

    await new Promise<void>((resolve) => setTimeout(resolve, 1_500));
  }

  if (last === null) {
    throw new Error("支付状态查询超时");
  }

  return last;
}

import { NextResponse } from "next/server";

import { toApiError } from "@/lib/http/api-error";
import { resolveRequestId } from "@/lib/http/response";
import { createPaymentsServiceDependencies } from "@/lib/modules/payments/dependencies";
import { handlePaymentCallback } from "@/lib/modules/payments/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CALLBACK_HEADERS = [
  "wechatpay-timestamp",
  "wechatpay-nonce",
  "wechatpay-signature",
  "wechatpay-serial",
] as const;

export async function POST(request: Request): Promise<NextResponse> {
  const requestId = resolveRequestId(request);
  const rawBody = await request.text();
  const headers: Record<string, string> = {};

  for (const name of CALLBACK_HEADERS) {
    const value = request.headers.get(name);

    if (value !== null) {
      headers[name] = value;
    }
  }

  try {
    const outcome = await handlePaymentCallback(
      headers,
      rawBody,
      createPaymentsServiceDependencies(),
    );

    // 验签通过后的业务异常（金额不一致、迟到支付等）已落库进入人工/自动处理，
    // 返回 SUCCESS 避免微信无意义重试；未知支付单同样停止重试。
    return NextResponse.json(
      { code: "SUCCESS", message: "成功", outcome, requestId },
      { status: 200 },
    );
  } catch (error) {
    const apiError = toApiError(error);

    return NextResponse.json(
      { code: "FAIL", message: apiError.message, requestId },
      { status: apiError.status },
    );
  }
}

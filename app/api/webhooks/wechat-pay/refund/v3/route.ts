import { NextResponse } from "next/server";

import { toApiError } from "@/lib/http/api-error";
import { resolveRequestId } from "@/lib/http/response";
import { createPaymentsServiceDependencies } from "@/lib/modules/payments/dependencies";
import { handleRefundCallback } from "@/lib/modules/payments/service";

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
    const result = await handleRefundCallback(
      headers,
      rawBody,
      createPaymentsServiceDependencies(),
    );

    return NextResponse.json(
      { code: "SUCCESS", message: "成功", ...result, requestId },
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

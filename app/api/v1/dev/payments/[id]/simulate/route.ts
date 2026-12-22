import { z } from "zod";

import {
  jsonOk,
  withApiErrorHandlingContext,
} from "@/lib/http/response";
import { createUserAuthDependencies } from "@/lib/modules/auth/user-dependencies";
import { requireUserSession } from "@/lib/modules/auth/user-session";
import { assertUserActiveRole } from "@/lib/modules/auth/user-service";
import { getPaymentAdapter } from "@/lib/modules/payments/adapter";
import { createPaymentsServiceDependencies } from "@/lib/modules/payments/dependencies";
import { simulatePaymentSuccess } from "@/lib/modules/payments/service";
import { DomainError } from "@/lib/shared/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  readonly params: Promise<{ id: string }>;
}

/**
 * 仅开发/测试环境的模拟支付入口。
 * 生产环境或显式关闭模拟时返回 404，不暴露该能力。
 */
export const POST = withApiErrorHandlingContext<RouteContext>(
  async (request, requestId, context) => {
    if (getPaymentAdapter().mode !== "simulation") {
      throw new DomainError("NOT_FOUND", "资源不存在", 404);
    }

    const { id } = await context.params;
    const paymentId = z.string().uuid().parse(id);
    const session = await requireUserSession(
      request,
      createUserAuthDependencies(),
    );
    assertUserActiveRole(session, "customer");

    const outcome = await simulatePaymentSuccess(
      paymentId,
      session.userId,
      createPaymentsServiceDependencies(),
    );

    return jsonOk({ outcome }, requestId);
  },
);

import { z } from "zod";

import {
  jsonOk,
  withApiErrorHandlingContext,
} from "@/lib/http/response";
import { parseOptionalJsonBody } from "@/lib/http/validation";
import { createUserAuthDependencies } from "@/lib/modules/auth/user-dependencies";
import { requireUserSession } from "@/lib/modules/auth/user-session";
import { assertUserActiveRole } from "@/lib/modules/auth/user-service";
import { createOrderServiceDependencies } from "@/lib/modules/orders/dependencies";
import { cancelOrder } from "@/lib/modules/orders/service";
import { createPaymentsServiceDependencies } from "@/lib/modules/payments/dependencies";
import { refundOrder } from "@/lib/modules/payments/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  readonly params: Promise<{ id: string }>;
}

const cancelSchema = z.object({
  reason: z.string().trim().max(500).optional(),
});

export const POST = withApiErrorHandlingContext<RouteContext>(
  async (request, requestId, context) => {
    const { id } = await context.params;
    const orderId = z.string().uuid().parse(id);
    const body = await parseOptionalJsonBody(request, cancelSchema, {});
    const session = await requireUserSession(
      request,
      createUserAuthDependencies(),
    );
    assertUserActiveRole(session, "customer");

    const result = await cancelOrder(
      session.userId,
      orderId,
      { reason: body.reason },
      createOrderServiceDependencies(),
    );

    const refund =
      result.refundAmountCents > 0
        ? await refundOrder(
            orderId,
            {
              reasonCode: "customer_cancelled",
              reasonText: body.reason ?? "用户主动取消",
              actorType: "customer",
              actorId: session.userId,
            },
            createPaymentsServiceDependencies(),
          )
        : null;

    return jsonOk(
      {
        order: result.order,
        refundAmountCents: result.refundAmountCents,
        refund,
      },
      requestId,
    );
  },
);

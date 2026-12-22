import { z } from "zod";

import {
  jsonOk,
  withApiErrorHandlingContext,
} from "@/lib/http/response";
import { parseJsonBody } from "@/lib/http/validation";
import { createMerchantServiceDependencies } from "@/lib/modules/merchants/dependencies";
import { requireMerchantSession } from "@/lib/modules/merchants/session";
import { createOrderServiceDependencies } from "@/lib/modules/orders/dependencies";
import { rejectMerchantOrder } from "@/lib/modules/orders/service";
import { createPaymentsServiceDependencies } from "@/lib/modules/payments/dependencies";
import { refundOrder } from "@/lib/modules/payments/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  readonly params: Promise<{ id: string }>;
}

const rejectSchema = z.object({
  reason: z.string().trim().min(1).max(500),
});

export const POST = withApiErrorHandlingContext<RouteContext>(
  async (request, requestId, context) => {
    const { id } = await context.params;
    const orderId = z.string().uuid().parse(id);
    const body = await parseJsonBody(request, rejectSchema);
    const { merchantContext, userSession } = await requireMerchantSession(
      request,
      createMerchantServiceDependencies(),
    );

    const rejected = await rejectMerchantOrder(
      merchantContext.merchant.id,
      orderId,
      body.reason,
      createOrderServiceDependencies(),
    );

    const refund = await refundOrder(
      orderId,
      {
        reasonCode: "merchant_rejected",
        reasonText: body.reason,
        actorType: "merchant",
        actorId: userSession.userId,
      },
      createPaymentsServiceDependencies(),
    );

    return jsonOk(
      { order: rejected.order, refund },
      requestId,
    );
  },
);

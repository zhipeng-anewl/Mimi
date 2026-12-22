import { z } from "zod";

import {
  jsonOk,
  withApiErrorHandlingContext,
} from "@/lib/http/response";
import { createMerchantServiceDependencies } from "@/lib/modules/merchants/dependencies";
import { requireMerchantSession } from "@/lib/modules/merchants/session";
import { createOrderServiceDependencies } from "@/lib/modules/orders/dependencies";
import { acceptMerchantOrder } from "@/lib/modules/orders/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  readonly params: Promise<{ id: string }>;
}

export const POST = withApiErrorHandlingContext<RouteContext>(
  async (request, requestId, context) => {
    const { id } = await context.params;
    const orderId = z.string().uuid().parse(id);
    const { merchantContext } = await requireMerchantSession(
      request,
      createMerchantServiceDependencies(),
    );

    const order = await acceptMerchantOrder(
      merchantContext.merchant.id,
      orderId,
      createOrderServiceDependencies(),
    );

    return jsonOk({ order }, requestId);
  },
);

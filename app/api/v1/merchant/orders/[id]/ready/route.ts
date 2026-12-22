import { z } from "zod";

import {
  jsonOk,
  withApiErrorHandlingContext,
} from "@/lib/http/response";
import { getConfigService } from "@/lib/modules/config/singleton";
import { createDeliveryServiceDependencies } from "@/lib/modules/delivery/dependencies";
import {
  createMerchantSelfTaskForOrder,
  createPlatformTaskForOrder,
} from "@/lib/modules/delivery/service";
import { createMerchantServiceDependencies } from "@/lib/modules/merchants/dependencies";
import { requireMerchantSession } from "@/lib/modules/merchants/session";
import { createOrderServiceDependencies } from "@/lib/modules/orders/dependencies";
import { markOrderReady } from "@/lib/modules/orders/service";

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

    const order = await markOrderReady(
      merchantContext.merchant.id,
      orderId,
      createOrderServiceDependencies(),
    );

    const deliveryDeps = createDeliveryServiceDependencies();
    let task = null;

    if (order.deliveryProvider === "platform") {
      const availableMinutes = await getConfigService().get(
        "delivery.task_available_timeout_minutes",
      );
      task = await createPlatformTaskForOrder(orderId, availableMinutes, deliveryDeps);
    } else {
      task = await createMerchantSelfTaskForOrder(orderId, deliveryDeps);
    }

    return jsonOk({ order, task }, requestId);
  },
);

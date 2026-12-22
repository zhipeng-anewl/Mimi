import { z } from "zod";

import {
  jsonOk,
  withApiErrorHandlingContext,
} from "@/lib/http/response";
import { createDeliveryServiceDependencies } from "@/lib/modules/delivery/dependencies";
import {
  findActiveTaskForOrder,
  startDelivery,
} from "@/lib/modules/delivery/service";
import { createMerchantServiceDependencies } from "@/lib/modules/merchants/dependencies";
import { requireMerchantSession } from "@/lib/modules/merchants/session";
import { createOrderServiceDependencies } from "@/lib/modules/orders/dependencies";
import { getMerchantOrder } from "@/lib/modules/orders/service";
import { DomainError } from "@/lib/shared/errors";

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

    const order = await getMerchantOrder(
      merchantContext.merchant.id,
      orderId,
      createOrderServiceDependencies(),
    );

    if (order.deliveryProvider !== "merchant_self") {
      throw new DomainError(
        "NOT_SELF_DELIVERY",
        "该订单不是商家自配送",
        409,
      );
    }

    const deliveryDeps = createDeliveryServiceDependencies();
    const task = await findActiveTaskForOrder(orderId, deliveryDeps);

    if (task === null) {
      throw new DomainError("TASK_NOT_FOUND", "配送任务不存在", 404);
    }

    const updated = await startDelivery(
      "merchant",
      merchantContext.merchant.id,
      task.id,
      deliveryDeps,
    );

    return jsonOk({ task: updated }, requestId);
  },
);

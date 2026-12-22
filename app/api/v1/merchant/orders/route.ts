import { z } from "zod";

import { ORDER_STATUSES } from "@/lib/db/schema/enums";
import { jsonOk, withApiErrorHandling } from "@/lib/http/response";
import { createMerchantServiceDependencies } from "@/lib/modules/merchants/dependencies";
import { requireMerchantSession } from "@/lib/modules/merchants/session";
import { createOrderServiceDependencies } from "@/lib/modules/orders/dependencies";
import { listMerchantOrders } from "@/lib/modules/orders/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const statusSchema = z.enum(ORDER_STATUSES).optional();

export const GET = withApiErrorHandling(async (request, requestId) => {
  const { merchantContext } = await requireMerchantSession(
    request,
    createMerchantServiceDependencies(),
  );
  const url = new URL(request.url);
  const rawStatus = url.searchParams.get("status");
  const status =
    rawStatus === null || rawStatus.length === 0
      ? null
      : (statusSchema.parse(rawStatus) ?? null);

  const orders = await listMerchantOrders(
    merchantContext.merchant.id,
    status,
    createOrderServiceDependencies(),
  );

  return jsonOk({ orders }, requestId);
});

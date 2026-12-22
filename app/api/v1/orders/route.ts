import { ApiError } from "@/lib/http/api-error";
import { jsonOk, withApiErrorHandling } from "@/lib/http/response";
import { parseJsonBody } from "@/lib/http/validation";
import { createUserAuthDependencies } from "@/lib/modules/auth/user-dependencies";
import { requireUserSession } from "@/lib/modules/auth/user-session";
import { assertUserActiveRole } from "@/lib/modules/auth/user-service";
import { createOrderServiceDependencies } from "@/lib/modules/orders/dependencies";
import { checkoutSchema } from "@/lib/modules/orders/schemas";
import { createOrder, listOrders } from "@/lib/modules/orders/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = withApiErrorHandling(async (request, requestId) => {
  const session = await requireUserSession(
    request,
    createUserAuthDependencies(),
  );
  assertUserActiveRole(session, "customer");

  const orders = await listOrders(
    session.userId,
    createOrderServiceDependencies(),
  );

  return jsonOk({ orders }, requestId);
});

export const POST = withApiErrorHandling(async (request, requestId) => {
  const clientRequestId = request.headers.get("idempotency-key")?.trim();

  if (
    clientRequestId === undefined ||
    clientRequestId.length === 0 ||
    clientRequestId.length > 64
  ) {
    throw new ApiError(
      400,
      "IDEMPOTENCY_KEY_REQUIRED",
      "创建订单需要 Idempotency-Key 请求头",
    );
  }

  const body = await parseJsonBody(request, checkoutSchema);
  const session = await requireUserSession(
    request,
    createUserAuthDependencies(),
  );
  assertUserActiveRole(session, "customer");

  const order = await createOrder(
    session.userId,
    { ...body, clientRequestId },
    createOrderServiceDependencies(),
  );

  return jsonOk({ order }, requestId);
});

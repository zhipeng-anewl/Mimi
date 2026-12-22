import { jsonOk, withApiErrorHandling } from "@/lib/http/response";
import { parseJsonBody } from "@/lib/http/validation";
import { createUserAuthDependencies } from "@/lib/modules/auth/user-dependencies";
import { requireUserSession } from "@/lib/modules/auth/user-session";
import { assertUserActiveRole } from "@/lib/modules/auth/user-service";
import { createOrderServiceDependencies } from "@/lib/modules/orders/dependencies";
import { checkoutSchema } from "@/lib/modules/orders/schemas";
import { previewOrder } from "@/lib/modules/orders/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = withApiErrorHandling(async (request, requestId) => {
  const body = await parseJsonBody(request, checkoutSchema);
  const session = await requireUserSession(
    request,
    createUserAuthDependencies(),
  );
  assertUserActiveRole(session, "customer");

  const preview = await previewOrder(
    session.userId,
    body,
    createOrderServiceDependencies(),
  );

  return jsonOk({ preview }, requestId);
});

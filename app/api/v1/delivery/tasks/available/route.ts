import { jsonOk, withApiErrorHandling } from "@/lib/http/response";
import { createUserAuthDependencies } from "@/lib/modules/auth/user-dependencies";
import { requireUserSession } from "@/lib/modules/auth/user-session";
import { assertUserActiveRole } from "@/lib/modules/auth/user-service";
import { createDeliveryServiceDependencies } from "@/lib/modules/delivery/dependencies";
import { listTaskPool } from "@/lib/modules/delivery/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = withApiErrorHandling(async (request, requestId) => {
  const session = await requireUserSession(
    request,
    createUserAuthDependencies(),
  );
  assertUserActiveRole(session, "courier");

  const tasks = await listTaskPool(
    session.userId,
    createDeliveryServiceDependencies(),
  );

  return jsonOk({ tasks }, requestId);
});

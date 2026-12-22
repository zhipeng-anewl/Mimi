import { jsonOk, withApiErrorHandling } from "@/lib/http/response";
import { createUserAuthDependencies } from "@/lib/modules/auth/user-dependencies";
import { requireUserSession } from "@/lib/modules/auth/user-session";
import { assertUserActiveRole } from "@/lib/modules/auth/user-service";
import { createDeliveryServiceDependencies } from "@/lib/modules/delivery/dependencies";
import { listCourierTasks } from "@/lib/modules/delivery/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = withApiErrorHandling(async (request, requestId) => {
  const session = await requireUserSession(
    request,
    createUserAuthDependencies(),
  );
  assertUserActiveRole(session, "courier");

  const tasks = await listCourierTasks(
    session.userId,
    true,
    createDeliveryServiceDependencies(),
  );

  return jsonOk({ task: tasks[0] ?? null, tasks }, requestId);
});

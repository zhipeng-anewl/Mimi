import { jsonOk, withApiErrorHandling } from "@/lib/http/response";
import { createAdminAuthDependencies } from "@/lib/modules/auth/admin-dependencies";
import { requireAdminSession } from "@/lib/modules/auth/admin-session";
import { rotateAdminCsrfToken } from "@/lib/modules/auth/admin-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = withApiErrorHandling(async (request, requestId) => {
  const deps = createAdminAuthDependencies();
  const session = await requireAdminSession(request, deps);
  const csrfToken = await rotateAdminCsrfToken(session, deps);

  return jsonOk({ csrfToken }, requestId);
});

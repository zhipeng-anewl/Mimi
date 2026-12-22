import { jsonOk, withApiErrorHandling } from "@/lib/http/response";
import { createAdminAuthDependencies } from "@/lib/modules/auth/admin-dependencies";
import { toPublicAdminSession } from "@/lib/modules/auth/admin-public";
import { requireAdminSession } from "@/lib/modules/auth/admin-session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = withApiErrorHandling(async (request, requestId) => {
  const session = await requireAdminSession(
    request,
    createAdminAuthDependencies(),
  );

  return jsonOk(toPublicAdminSession(session), requestId);
});

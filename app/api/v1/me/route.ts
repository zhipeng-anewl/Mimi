import { jsonOk, withApiErrorHandling } from "@/lib/http/response";
import { createUserAuthDependencies } from "@/lib/modules/auth/user-dependencies";
import { toPublicUserSession } from "@/lib/modules/auth/user-public";
import { requireUserSession } from "@/lib/modules/auth/user-session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = withApiErrorHandling(async (request, requestId) => {
  const session = await requireUserSession(
    request,
    createUserAuthDependencies(),
  );

  return jsonOk(toPublicUserSession(session), requestId);
});

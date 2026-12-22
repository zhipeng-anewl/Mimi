import { jsonOk, withApiErrorHandling } from "@/lib/http/response";
import { createAccountServiceDependencies } from "@/lib/modules/account/dependencies";
import { getAccountRoles } from "@/lib/modules/account/service";
import { createUserAuthDependencies } from "@/lib/modules/auth/user-dependencies";
import { requireUserSession } from "@/lib/modules/auth/user-session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = withApiErrorHandling(async (request, requestId) => {
  const session = await requireUserSession(
    request,
    createUserAuthDependencies(),
  );

  const result = await getAccountRoles(
    {
      userId: session.userId,
      roles: session.roles,
      activeRole: session.activeRole,
    },
    createAccountServiceDependencies(),
  );

  return jsonOk(result, requestId);
});

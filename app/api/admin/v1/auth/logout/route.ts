import { getServerEnv } from "@/lib/env";
import { jsonOk, withApiErrorHandling } from "@/lib/http/response";
import { createAdminAuthDependencies } from "@/lib/modules/auth/admin-dependencies";
import { requireAdminSession } from "@/lib/modules/auth/admin-session";
import {
  revokeAdminSession,
  verifyAdminCsrf,
} from "@/lib/modules/auth/admin-service";
import {
  ADMIN_SESSION_COOKIE,
  readCookie,
} from "@/lib/modules/auth/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = withApiErrorHandling(async (request, requestId) => {
  const deps = createAdminAuthDependencies();
  const session = await requireAdminSession(request, deps);

  verifyAdminCsrf(session, request);

  const token = readCookie(
    request.headers.get("cookie"),
    ADMIN_SESSION_COOKIE,
  );

  if (token !== null) {
    await revokeAdminSession(token, deps, "logout");
  }

  const response = jsonOk({ loggedOut: true }, requestId);
  response.cookies.set({
    name: ADMIN_SESSION_COOKIE,
    value: "",
    httpOnly: true,
    secure: getServerEnv().NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: 0,
  });

  return response;
});

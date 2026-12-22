import { jsonOk, withApiErrorHandling } from "@/lib/http/response";
import { createUserAuthDependencies } from "@/lib/modules/auth/user-dependencies";
import { readUserToken } from "@/lib/modules/auth/user-session";
import { logoutUserSession } from "@/lib/modules/auth/user-service";
import { DomainError } from "@/lib/shared/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = withApiErrorHandling(async (request, requestId) => {
  const token = readUserToken(request);

  if (token === null) {
    throw new DomainError("UNAUTHENTICATED", "缺少用户会话", 401);
  }

  await logoutUserSession(token, createUserAuthDependencies());

  return jsonOk({ loggedOut: true }, requestId);
});

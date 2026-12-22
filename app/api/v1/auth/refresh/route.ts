import { DomainError } from "@/lib/shared/errors";
import { jsonOk, withApiErrorHandling } from "@/lib/http/response";
import { createUserAuthDependencies } from "@/lib/modules/auth/user-dependencies";
import { toPublicUserLogin } from "@/lib/modules/auth/user-public";
import { readUserToken } from "@/lib/modules/auth/user-session";
import { refreshUserSession } from "@/lib/modules/auth/user-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = withApiErrorHandling(async (request, requestId) => {
  const token = readUserToken(request);

  if (token === null) {
    throw new DomainError("UNAUTHENTICATED", "缺少用户会话", 401);
  }

  const result = await refreshUserSession(token, createUserAuthDependencies());

  if (result === null) {
    throw new DomainError("UNAUTHENTICATED", "用户会话无效或已过期", 401);
  }

  return jsonOk(toPublicUserLogin(result), requestId);
});

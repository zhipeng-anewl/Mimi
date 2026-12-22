import { DomainError } from "@/lib/shared/errors";

import { createUserAuthDependencies } from "./user-dependencies";
import {
  authenticateUserSession,
  type UserAuthDependencies,
} from "./user-service";
import type { UserSessionView } from "./user-types";
import { readBearerToken } from "./session";

export function readUserToken(request: Request): string | null {
  return readBearerToken(request);
}

export async function getUserSessionFromRequest(
  request: Request,
  deps: UserAuthDependencies = createUserAuthDependencies(),
): Promise<UserSessionView | null> {
  const token = readUserToken(request);

  if (token === null) {
    return null;
  }

  return authenticateUserSession(token, deps);
}

export async function requireUserSession(
  request: Request,
  deps: UserAuthDependencies = createUserAuthDependencies(),
): Promise<UserSessionView> {
  const session = await getUserSessionFromRequest(request, deps);

  if (session === null) {
    throw new DomainError("UNAUTHENTICATED", "用户会话无效或已过期", 401);
  }

  return session;
}

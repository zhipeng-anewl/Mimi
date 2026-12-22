import { cookies } from "next/headers";

import { DomainError } from "@/lib/shared/errors";

import { createAdminAuthDependencies } from "./admin-dependencies";
import {
  authenticateAdminSession,
  type AdminAuthDependencies,
} from "./admin-service";
import type { AdminSessionView } from "./admin-types";
import { ADMIN_SESSION_COOKIE, readCookie } from "./session";

function readTokenFromCookieHeader(cookieHeader: string | null): string | null {
  return readCookie(cookieHeader, ADMIN_SESSION_COOKIE);
}

export async function getAdminSessionFromRequest(
  request: Request,
  deps: AdminAuthDependencies = createAdminAuthDependencies(),
): Promise<AdminSessionView | null> {
  const token = readTokenFromCookieHeader(request.headers.get("cookie"));

  if (token === null) {
    return null;
  }

  return authenticateAdminSession(token, deps);
}

export async function requireAdminSession(
  request: Request,
  deps: AdminAuthDependencies = createAdminAuthDependencies(),
): Promise<AdminSessionView> {
  const session = await getAdminSessionFromRequest(request, deps);

  if (session === null) {
    throw new DomainError("UNAUTHENTICATED", "管理员会话无效或已过期", 401);
  }

  return session;
}

export async function getAdminSessionFromCookies(
  deps: AdminAuthDependencies = createAdminAuthDependencies(),
): Promise<AdminSessionView | null> {
  const store = await cookies();
  const token = store.get(ADMIN_SESSION_COOKIE)?.value;

  if (token === undefined || token.length === 0) {
    return null;
  }

  return authenticateAdminSession(token, deps);
}

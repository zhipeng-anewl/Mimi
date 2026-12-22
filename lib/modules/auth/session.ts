import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export const ADMIN_SESSION_COOKIE = "mimi_admin_session";
export const ADMIN_SESSION_HOURS = 8;

export interface SessionToken {
  readonly token: string;
  readonly tokenHash: string;
}

export function issueOpaqueToken(): SessionToken {
  const token = randomBytes(32).toString("base64url");

  return { token, tokenHash: hashSessionToken(token) };
}

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function tokensEqual(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left, "utf8");
  const rightBuffer = Buffer.from(right, "utf8");

  if (leftBuffer.length !== rightBuffer.length) {
    return false;
  }

  return timingSafeEqual(leftBuffer, rightBuffer);
}

export function readCookie(cookieHeader: string | null, name: string): string | null {
  if (cookieHeader === null) {
    return null;
  }

  for (const part of cookieHeader.split(";")) {
    const separator = part.indexOf("=");

    if (separator === -1) {
      continue;
    }

    const key = part.slice(0, separator).trim();

    if (key === name) {
      return part.slice(separator + 1).trim();
    }
  }

  return null;
}

export function readCsrfToken(request: Request): string | null {
  return request.headers.get("x-csrf-token");
}

export function verifyCsrfToken(token: string | null, storedHash: string | null): boolean {
  if (token === null || storedHash === null) {
    return false;
  }

  return tokensEqual(hashSessionToken(token), storedHash);
}

export function readBearerToken(request: Request): string | null {
  const authorization = request.headers.get("authorization");

  if (authorization === null) {
    return null;
  }

  const match = /^Bearer\s+(.+)$/i.exec(authorization);

  return match?.[1]?.trim() ?? null;
}

export function sessionExpiry(now: Date = new Date()): Date {
  return new Date(now.getTime() + ADMIN_SESSION_HOURS * 60 * 60 * 1000);
}

export function buildAdminSessionCookie(
  token: string,
  expiresAt: Date,
  secure: boolean,
  now: Date = new Date(),
): string {
  const maxAge = Math.max(
    0,
    Math.floor((expiresAt.getTime() - now.getTime()) / 1000),
  );

  return [
    `${ADMIN_SESSION_COOKIE}=${token}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Strict",
    `Max-Age=${maxAge}`,
    ...(secure ? ["Secure"] : []),
  ].join("; ");
}

export function buildClearAdminSessionCookie(secure: boolean): string {
  return [
    `${ADMIN_SESSION_COOKIE}=`,
    "Path=/",
    "HttpOnly",
    "SameSite=Strict",
    "Max-Age=0",
    ...(secure ? ["Secure"] : []),
  ].join("; ");
}

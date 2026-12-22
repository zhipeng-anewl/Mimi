import { DomainError } from "@/lib/shared/errors";
import { newId } from "@/lib/shared/id";
import { decryptSecret, type SecretBoxKeyring } from "@/lib/modules/privacy/secret-box";

import type {
  AdminAuthRepository,
  AdminLoginResult,
  AdminSessionRecord,
  AdminSessionView,
} from "./admin-types";
import {
  hashPassword,
  verifyPassword,
  verifyWithDummyHash,
} from "./password";
import {
  ADMIN_SESSION_HOURS,
  hashSessionToken,
  issueOpaqueToken,
  readCsrfToken,
  sessionExpiry,
  verifyCsrfToken,
} from "./session";
import { verifyTotpToken } from "./totp";

const DEFAULT_MAX_FAILED_ATTEMPTS = 5;
const DEFAULT_LOCK_MINUTES = 15;
const DEFAULT_REAUTH_WINDOW_MINUTES = 5;

export interface AdminAuthDependencies {
  readonly repository: AdminAuthRepository;
  readonly mfaKeyring: SecretBoxKeyring;
  readonly now?: () => Date;
  readonly maxFailedAttempts?: number;
  readonly lockMinutes?: number;
}

function currentTime(deps: AdminAuthDependencies): Date {
  return deps.now?.() ?? new Date();
}

function normalizeUsername(username: string): string {
  return username.trim().toLowerCase();
}

function toSessionView(session: AdminSessionRecord): AdminSessionView {
  return {
    id: session.id,
    userId: session.userId,
    expiresAt: session.expiresAt,
    lastReauthAt: session.lastReauthAt,
    csrfTokenHash: session.csrfTokenHash,
    admin: session.admin,
  };
}

function decryptTotpSecret(
  admin: AdminSessionRecord["admin"],
  keyring: SecretBoxKeyring,
): string {
  if (
    !admin.totpEnabled ||
    admin.totpSecretCiphertext === null ||
    admin.totpSecretIv === null
  ) {
    throw new DomainError(
      "MFA_NOT_CONFIGURED",
      "管理员尚未完成 TOTP 绑定",
      403,
    );
  }

  return decryptSecret(
    {
      ciphertext: admin.totpSecretCiphertext,
      iv: admin.totpSecretIv,
      keyVersion: admin.totpKeyVersion,
    },
    keyring,
  );
}

async function recordFailure(
  admin: AdminSessionRecord["admin"],
  deps: AdminAuthDependencies,
  now: Date,
): Promise<void> {
  const maxAttempts = deps.maxFailedAttempts ?? DEFAULT_MAX_FAILED_ATTEMPTS;
  const lockMinutes = deps.lockMinutes ?? DEFAULT_LOCK_MINUTES;
  const failedAttempts = admin.failedAttempts + 1;
  const lockedUntil =
    failedAttempts >= maxAttempts
      ? new Date(now.getTime() + lockMinutes * 60 * 1000)
      : null;

  await deps.repository.recordLoginFailure({
    adminId: admin.id,
    failedAttempts,
    lockedUntil,
  });
}

export async function loginAdmin(
  input: {
    username: string;
    password: string;
    totpCode: string;
  },
  deps: AdminAuthDependencies,
): Promise<AdminLoginResult> {
  const username = normalizeUsername(input.username);
  const admin = await deps.repository.findAdminByUsername(username);
  const now = currentTime(deps);

  if (admin === null) {
    await verifyWithDummyHash(input.password);
    throw new DomainError("INVALID_CREDENTIALS", "用户名或密码错误", 401);
  }

  if (admin.status !== "active") {
    throw new DomainError("ACCOUNT_DISABLED", "管理员账号已停用", 403);
  }

  if (admin.lockedUntil !== null && admin.lockedUntil > now) {
    throw new DomainError(
      "ACCOUNT_LOCKED",
      "登录失败次数过多，账号已暂时锁定",
      423,
    );
  }

  const passwordValid = await verifyPassword(admin.passwordHash, input.password);

  if (!passwordValid) {
    await recordFailure(admin, deps, now);
    throw new DomainError("INVALID_CREDENTIALS", "用户名或密码错误", 401);
  }

  const totpSecret = decryptTotpSecret(admin, deps.mfaKeyring);
  const totp = verifyTotpToken({
    secret: totpSecret,
    token: input.totpCode,
    lastCounter: admin.lastTotpStep,
    timestamp: now.getTime(),
  });

  if (!totp.valid || totp.counter === undefined) {
    await recordFailure(admin, deps, now);
    throw new DomainError("INVALID_TOTP", "动态验证码错误", 401);
  }

  const sessionToken = issueOpaqueToken();
  const csrfToken = issueOpaqueToken();
  const expiresAt = sessionExpiry(now);

  await deps.repository.completeLogin({
    session: {
      id: newId(),
      userId: admin.userId,
      tokenHash: sessionToken.tokenHash,
      activeRole: "admin",
      client: "admin_web",
      csrfTokenHash: csrfToken.tokenHash,
      mfaVerifiedAt: now,
      lastReauthAt: now,
      expiresAt,
    },
    adminId: admin.id,
    lastTotpStep: totp.counter,
    loggedInAt: now,
  });

  return {
    token: sessionToken.token,
    csrfToken: csrfToken.token,
    expiresAt,
    admin,
  };
}

export async function authenticateAdminSession(
  token: string,
  deps: AdminAuthDependencies,
): Promise<AdminSessionView | null> {
  const now = currentTime(deps);
  const session = await deps.repository.findSessionByTokenHash(
    hashSessionToken(token),
  );

  if (
    session === null ||
    session.revokedAt !== null ||
    session.expiresAt <= now ||
    session.mfaVerifiedAt === null ||
    session.admin.status !== "active"
  ) {
    return null;
  }

  await deps.repository.touchSession(session.id, now);

  return toSessionView(session);
}

export async function revokeAdminSession(
  token: string,
  deps: AdminAuthDependencies,
  reason = "logout",
): Promise<void> {
  const session = await deps.repository.findSessionByTokenHash(
    hashSessionToken(token),
  );

  if (session !== null && session.revokedAt === null) {
    await deps.repository.revokeSession(session.id, currentTime(deps), reason);
  }
}

export async function rotateAdminCsrfToken(
  session: AdminSessionView,
  deps: AdminAuthDependencies,
): Promise<string> {
  const csrfToken = issueOpaqueToken();
  await deps.repository.updateSessionCsrf(session.id, csrfToken.tokenHash);
  return csrfToken.token;
}

export function verifyAdminCsrf(
  session: AdminSessionView,
  request: Request,
): void {
  if (!verifyCsrfToken(readCsrfToken(request), session.csrfTokenHash)) {
    throw new DomainError("CSRF_INVALID", "CSRF 校验失败", 403);
  }
}

export async function reauthenticateAdmin(
  session: AdminSessionView,
  input: { password: string; totpCode: string },
  deps: AdminAuthDependencies,
): Promise<Date> {
  const passwordValid = await verifyPassword(
    session.admin.passwordHash,
    input.password,
  );

  if (!passwordValid) {
    throw new DomainError("INVALID_CREDENTIALS", "密码错误", 401);
  }

  const totpSecret = decryptTotpSecret(session.admin, deps.mfaKeyring);
  const now = currentTime(deps);
  const totp = verifyTotpToken({
    secret: totpSecret,
    token: input.totpCode,
    lastCounter: session.admin.lastTotpStep,
    timestamp: now.getTime(),
  });

  if (!totp.valid || totp.counter === undefined) {
    throw new DomainError("INVALID_TOTP", "动态验证码错误", 401);
  }

  await deps.repository.updateAdminTotpStep(session.admin.id, totp.counter);
  await deps.repository.updateSessionReauth(session.id, now);

  return now;
}

export async function changeAdminPassword(
  session: AdminSessionView,
  input: { currentPassword: string; newPassword: string },
  deps: AdminAuthDependencies,
): Promise<void> {
  const currentValid = await verifyPassword(
    session.admin.passwordHash,
    input.currentPassword,
  );

  if (!currentValid) {
    throw new DomainError("INVALID_CREDENTIALS", "当前密码错误", 401);
  }

  const passwordHash = await hashPassword(input.newPassword);
  const now = currentTime(deps);

  await deps.repository.updateAdminPassword({
    adminId: session.admin.id,
    passwordHash,
    changedAt: now,
  });
  await deps.repository.revokeOtherSessions({
    userId: session.userId,
    currentSessionId: session.id,
    at: now,
    reason: "password_changed",
  });
}

export function assertRecentReauth(
  session: AdminSessionView,
  deps: AdminAuthDependencies,
  windowMinutes = DEFAULT_REAUTH_WINDOW_MINUTES,
): void {
  const now = currentTime(deps);
  const threshold = now.getTime() - windowMinutes * 60 * 1000;

  if (session.lastReauthAt === null || session.lastReauthAt.getTime() < threshold) {
    throw new DomainError(
      "REAUTH_REQUIRED",
      "该操作需要重新验证密码和动态验证码",
      401,
    );
  }
}

export function adminSessionTtlHours(): number {
  return ADMIN_SESSION_HOURS;
}

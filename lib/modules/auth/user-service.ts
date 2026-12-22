import { DomainError } from "@/lib/shared/errors";
import { newId } from "@/lib/shared/id";

import type {
  UserAuthRepository,
  UserLoginResult,
  UserSessionView,
  WechatCodeExchange,
} from "./user-types";
import {
  hashSessionToken,
  issueOpaqueToken,
} from "./session";

const USER_SESSION_DAYS = 30;

export interface UserAuthDependencies {
  readonly repository: UserAuthRepository;
  readonly exchange: WechatCodeExchange;
  readonly now?: () => Date;
}

function currentTime(deps: UserAuthDependencies): Date {
  return deps.now?.() ?? new Date();
}

function userSessionExpiry(now: Date): Date {
  return new Date(now.getTime() + USER_SESSION_DAYS * 24 * 60 * 60 * 1000);
}

function toSessionView(
  session: Awaited<ReturnType<UserAuthRepository["findSessionByTokenHash"]>>,
  roles: readonly UserSessionView["roles"][number][],
): UserSessionView | null {
  if (session === null) {
    return null;
  }

  return {
    id: session.id,
    userId: session.userId,
    activeRole: session.activeRole,
    expiresAt: session.expiresAt,
    user: session.user,
    roles,
  };
}

export async function loginWithWechat(
  input: {
    code: string;
    agreementVersion: string;
    ipHash: string | null;
  },
  deps: UserAuthDependencies,
): Promise<UserLoginResult> {
  const profile = await deps.exchange.exchangeCode(input.code);

  const [userAgreementPublished, privacyAgreementPublished] = await Promise.all([
    deps.repository.isAgreementPublished("user", input.agreementVersion),
    deps.repository.isAgreementPublished("privacy", input.agreementVersion),
  ]);

  if (!userAgreementPublished || !privacyAgreementPublished) {
    throw new DomainError(
      "AGREEMENT_VERSION_INVALID",
      "用户协议或隐私政策版本已更新，请重新确认",
      400,
    );
  }

  const { user } = await deps.repository.findOrCreateWechatUser(profile);

  if (user.status !== "active") {
    throw new DomainError("ACCOUNT_DISABLED", "账号已被停用", 403);
  }

  await deps.repository.recordAgreements({
    userId: user.id,
    version: input.agreementVersion,
    ipHash: input.ipHash,
  });

  const roles = await deps.repository.listActiveRoles(user.id);

  if (!roles.includes("customer")) {
    throw new DomainError("ROLE_UNAVAILABLE", "当前账号没有点餐权限", 403);
  }

  const token = issueOpaqueToken();
  const now = currentTime(deps);
  const expiresAt = userSessionExpiry(now);

  await deps.repository.createSession({
    id: newId(),
    userId: user.id,
    tokenHash: token.tokenHash,
    activeRole: "customer",
    client: "mini_program",
    expiresAt,
  });

  return {
    token: token.token,
    expiresAt,
    user,
    roles,
    activeRole: "customer",
  };
}

export async function authenticateUserSession(
  token: string,
  deps: UserAuthDependencies,
): Promise<UserSessionView | null> {
  const now = currentTime(deps);
  const session = await deps.repository.findSessionByTokenHash(
    hashSessionToken(token),
  );

  if (
    session === null ||
    session.client !== "mini_program" ||
    session.revokedAt !== null ||
    session.expiresAt <= now ||
    session.user.status !== "active"
  ) {
    return null;
  }

  const roles = await deps.repository.listActiveRoles(session.userId);

  if (roles.length === 0 || !roles.includes(session.activeRole)) {
    return null;
  }

  await deps.repository.touchSession(session.id, now);

  return toSessionView(session, roles);
}

export async function refreshUserSession(
  token: string,
  deps: UserAuthDependencies,
): Promise<UserLoginResult | null> {
  const session = await authenticateUserSession(token, deps);

  if (session === null) {
    return null;
  }

  const newToken = issueOpaqueToken();
  const now = currentTime(deps);
  const expiresAt = userSessionExpiry(now);

  await deps.repository.rotateSession({
    oldSessionId: session.id,
    newSession: {
      id: newId(),
      userId: session.userId,
      tokenHash: newToken.tokenHash,
      activeRole: session.activeRole,
      client: "mini_program",
      expiresAt,
    },
    at: now,
  });

  return {
    token: newToken.token,
    expiresAt,
    user: session.user,
    roles: session.roles,
    activeRole: session.activeRole,
  };
}

export async function logoutUserSession(
  token: string,
  deps: UserAuthDependencies,
): Promise<void> {
  const session = await deps.repository.findSessionByTokenHash(
    hashSessionToken(token),
  );

  if (session !== null && session.revokedAt === null) {
    await deps.repository.revokeSession(
      session.id,
      currentTime(deps),
      "logout",
    );
  }
}

export async function switchUserActiveRole(
  session: UserSessionView,
  role: UserSessionView["roles"][number],
  deps: UserAuthDependencies,
): Promise<UserSessionView> {
  if (!session.roles.includes(role)) {
    throw new DomainError("ROLE_UNAVAILABLE", "当前账号没有该角色", 403);
  }

  await deps.repository.updateSessionRole(session.id, role);

  return { ...session, activeRole: role };
}

export async function getUserOpenid(
  userId: string,
  deps: UserAuthDependencies,
): Promise<string | null> {
  return deps.repository.findOpenidByUserId(userId);
}

export function assertUserActiveRole(
  session: UserSessionView,
  role: UserSessionView["activeRole"],
): void {
  if (session.activeRole !== role) {
    throw new DomainError("ROLE_UNAVAILABLE", "当前角色无权执行该操作", 403);
  }
}

export function userSessionTtlDays(): number {
  return USER_SESSION_DAYS;
}

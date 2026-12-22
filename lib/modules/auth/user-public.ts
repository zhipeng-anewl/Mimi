import type { UserRole } from "@/lib/db/schema/enums";

import type {
  UserAccount,
  UserLoginResult,
  UserSessionView,
} from "./user-types";

export interface PublicUser {
  readonly id: string;
  readonly displayName: string | null;
}

export interface PublicUserSession {
  readonly user: PublicUser;
  readonly roles: readonly UserRole[];
  readonly activeRole: UserRole;
  readonly expiresAt: string;
}

export interface PublicUserLogin extends PublicUserSession {
  readonly token: string;
}

export function toPublicUser(user: UserAccount): PublicUser {
  return { id: user.id, displayName: user.displayName };
}

export function toPublicUserSession(
  session: UserSessionView,
): PublicUserSession {
  return {
    user: toPublicUser(session.user),
    roles: session.roles,
    activeRole: session.activeRole,
    expiresAt: session.expiresAt.toISOString(),
  };
}

export function toPublicUserLogin(result: UserLoginResult): PublicUserLogin {
  return {
    token: result.token,
    user: toPublicUser(result.user),
    roles: result.roles,
    activeRole: result.activeRole,
    expiresAt: result.expiresAt.toISOString(),
  };
}

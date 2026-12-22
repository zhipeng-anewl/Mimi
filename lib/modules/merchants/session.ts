import { DomainError } from "@/lib/shared/errors";

import { createUserAuthDependencies } from "@/lib/modules/auth/user-dependencies";
import { requireUserSession } from "@/lib/modules/auth/user-session";
import { assertUserActiveRole } from "@/lib/modules/auth/user-service";
import type { UserSessionView } from "@/lib/modules/auth/user-types";

import { createMerchantServiceDependencies } from "./dependencies";
import {
  requireMerchantContext,
  type MerchantServiceDependencies,
} from "./service";
import type { MerchantContext } from "./types";

export interface MerchantSession {
  readonly userSession: UserSessionView;
  readonly merchantContext: MerchantContext;
}

export async function requireMerchantSession(
  request: Request,
  merchantDeps: MerchantServiceDependencies = createMerchantServiceDependencies(),
): Promise<MerchantSession> {
  const userSession = await requireUserSession(
    request,
    createUserAuthDependencies(),
  );
  assertUserActiveRole(userSession, "merchant");

  if (userSession.user.status !== "active") {
    throw new DomainError("ACCOUNT_DISABLED", "账号已被停用", 403);
  }

  const merchantContext = await requireMerchantContext(
    userSession.userId,
    merchantDeps,
  );

  return { userSession, merchantContext };
}

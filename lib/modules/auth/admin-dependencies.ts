import { loadAdminMfaKeyring } from "@/lib/modules/privacy/secret-box";

import { createDrizzleAdminAuthRepository } from "./admin-repository";
import type { AdminAuthDependencies } from "./admin-service";

export function createAdminAuthDependencies(): AdminAuthDependencies {
  return {
    repository: createDrizzleAdminAuthRepository(),
    mfaKeyring: loadAdminMfaKeyring(),
  };
}

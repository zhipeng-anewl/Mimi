import { loadPiiKeyring } from "@/lib/modules/privacy/secret-box";

import { createDrizzleMerchantRepository } from "./repository";
import type { MerchantServiceDependencies } from "./service";

export function createMerchantServiceDependencies(): MerchantServiceDependencies {
  return {
    repository: createDrizzleMerchantRepository(),
    piiKeyring: loadPiiKeyring(),
  };
}

import { loadPiiKeyring } from "@/lib/modules/privacy/secret-box";

import { createDrizzleAddressRepository } from "./repository";
import type { AddressServiceDependencies } from "./service";

export function createAddressServiceDependencies(): AddressServiceDependencies {
  return {
    repository: createDrizzleAddressRepository(),
    piiKeyring: loadPiiKeyring(),
  };
}

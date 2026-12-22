import { createUserAuthDependencies } from "@/lib/modules/auth/user-dependencies";
import { createMerchantServiceDependencies } from "@/lib/modules/merchants/dependencies";
import { createOrderServiceDependencies } from "@/lib/modules/orders/dependencies";

import { getPaymentAdapter } from "./adapter";
import { createDrizzlePaymentsRepository } from "./repository";
import type { PaymentsServiceDependencies } from "./service";

export function createPaymentsServiceDependencies(): PaymentsServiceDependencies {
  return {
    repository: createDrizzlePaymentsRepository(),
    adapter: getPaymentAdapter(),
    orderDeps: createOrderServiceDependencies(),
    merchantDeps: createMerchantServiceDependencies(),
    userDeps: createUserAuthDependencies(),
  };
}

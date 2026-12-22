import { createDeliveryServiceDependencies } from "@/lib/modules/delivery/dependencies";
import { findCourierProfile } from "@/lib/modules/delivery/service";
import { createMerchantServiceDependencies } from "@/lib/modules/merchants/dependencies";
import { getMerchantApplicationForUser } from "@/lib/modules/merchants/service";

import type { AccountServiceDependencies } from "./service";

export function createAccountServiceDependencies(): AccountServiceDependencies {
  const merchants = createMerchantServiceDependencies();
  const delivery = createDeliveryServiceDependencies();

  return {
    findMerchant: (userId) => getMerchantApplicationForUser(userId, merchants),
    findCourier: (userId) => findCourierProfile(userId, delivery),
  };
}

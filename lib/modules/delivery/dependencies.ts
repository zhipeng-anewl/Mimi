import { createOrderServiceDependencies } from "@/lib/modules/orders/dependencies";

import { createDrizzleDeliveryRepository } from "./repository";
import type { DeliveryServiceDependencies } from "./service";

export function createDeliveryServiceDependencies(): DeliveryServiceDependencies {
  return {
    repository: createDrizzleDeliveryRepository(),
    orderDeps: createOrderServiceDependencies(),
  };
}

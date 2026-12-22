import { createDrizzleOrderRepository } from "./repository";
import type { OrderServiceDependencies } from "./service";

export function createOrderServiceDependencies(): OrderServiceDependencies {
  return {
    repository: createDrizzleOrderRepository(),
  };
}

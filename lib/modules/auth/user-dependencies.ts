import { createDrizzleUserAuthRepository } from "./user-repository";
import type { UserAuthDependencies } from "./user-service";
import { createWechatCodeExchange } from "./wechat-exchange";

export function createUserAuthDependencies(): UserAuthDependencies {
  return {
    repository: createDrizzleUserAuthRepository(),
    exchange: createWechatCodeExchange(),
  };
}

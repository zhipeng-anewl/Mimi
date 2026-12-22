import type { CourierProfileRecord } from "@/lib/modules/delivery/types";
import type { MerchantView } from "@/lib/modules/merchants/types";

import type { AccountRolesInput, AccountRolesView } from "./types";

export interface AccountServiceDependencies {
  readonly findMerchant: (userId: string) => Promise<MerchantView | null>;
  readonly findCourier: (
    userId: string,
  ) => Promise<CourierProfileRecord | null>;
}

/**
 * 登录入口与「我的」页共用的角色视图。
 * 只读聚合商家与配送员的资质状态，不改变任何账号数据，也不授予权限。
 */
export async function getAccountRoles(
  input: AccountRolesInput,
  deps: AccountServiceDependencies,
): Promise<AccountRolesView> {
  const [merchant, courier] = await Promise.all([
    deps.findMerchant(input.userId),
    deps.findCourier(input.userId),
  ]);

  return {
    activeRole: input.activeRole,
    roles: input.roles,
    merchant:
      merchant === null
        ? null
        : { id: merchant.id, name: merchant.name, status: merchant.status },
    courier:
      courier === null
        ? null
        : {
            status: courier.status,
            availabilityStatus: courier.availabilityStatus,
          },
  };
}

import type { CourierStatus, UserRoleStatus } from "@/lib/db/schema/enums";

export interface CourierRoleSync {
  readonly status: UserRoleStatus;
}

/**
 * 配送员资质状态 → `user_roles` 中 courier 角色应处的状态。
 *
 * 只有审核通过才授予 courier 角色；暂停时同步停权，保证 `user_roles`
 * 与 `courier_profiles` 始终一致。待审核与拒绝不写角色行。
 */
export function courierRoleSyncFor(status: CourierStatus): CourierRoleSync | null {
  if (status === "approved") {
    return { status: "active" };
  }

  if (status === "suspended") {
    return { status: "suspended" };
  }

  return null;
}

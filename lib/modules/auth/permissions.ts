import type { AdminRole } from "@/lib/db/schema/enums";
import { DomainError } from "@/lib/shared/errors";

export const ADMIN_PERMISSIONS = [
  "admin:read",
  "admin:manage",
  "merchant:review",
  "courier:review",
  "order:read",
  "order:intervene",
  "delivery:manage",
  "after_sale:read",
  "after_sale:write",
  "refund:execute",
  "finance:read",
  "finance:write",
  "config:read",
  "config:write",
  "user:read",
  "user:disable",
  "audit:read",
] as const;

export type AdminPermission = (typeof ADMIN_PERMISSIONS)[number];

const PERMISSIONS_BY_ROLE: Record<AdminRole, readonly AdminPermission[]> = {
  super_admin: ADMIN_PERMISSIONS,
  operations: [
    "admin:read",
    "merchant:review",
    "courier:review",
    "order:read",
    "order:intervene",
    "delivery:manage",
    "after_sale:read",
    "after_sale:write",
    "config:read",
    "config:write",
    "user:read",
    "audit:read",
  ],
  finance: [
    "admin:read",
    "order:read",
    "after_sale:read",
    "refund:execute",
    "finance:read",
    "finance:write",
    "config:read",
    "audit:read",
  ],
  support: [
    "admin:read",
    "order:read",
    "after_sale:read",
    "user:read",
    "config:read",
  ],
};

export function permissionsForAdminRole(
  role: AdminRole,
): readonly AdminPermission[] {
  return PERMISSIONS_BY_ROLE[role];
}

export function hasAdminPermission(
  role: AdminRole,
  permission: AdminPermission,
): boolean {
  return PERMISSIONS_BY_ROLE[role].includes(permission);
}

export function assertAdminPermission(
  role: AdminRole,
  permission: AdminPermission,
): void {
  if (!hasAdminPermission(role, permission)) {
    throw new DomainError("FORBIDDEN", "当前管理员没有该操作权限", 403);
  }
}

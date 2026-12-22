import type { AdminRole } from "@/lib/db/schema/enums";

import { permissionsForAdminRole, type AdminPermission } from "./permissions";
import type { AdminAccount, AdminSessionView } from "./admin-types";

export interface PublicAdmin {
  readonly id: string;
  readonly userId: string;
  readonly username: string;
  readonly role: AdminRole;
  readonly mustChangePassword: boolean;
}

export interface PublicAdminSession {
  readonly admin: PublicAdmin;
  readonly expiresAt: string;
  readonly permissions: readonly AdminPermission[];
}

export function toPublicAdmin(admin: AdminAccount): PublicAdmin {
  return {
    id: admin.id,
    userId: admin.userId,
    username: admin.username,
    role: admin.adminRole,
    mustChangePassword: admin.mustChangePassword,
  };
}

export function toPublicAdminSession(
  session: AdminSessionView,
): PublicAdminSession {
  return {
    admin: toPublicAdmin(session.admin),
    expiresAt: session.expiresAt.toISOString(),
    permissions: permissionsForAdminRole(session.admin.adminRole),
  };
}

import { jsonOk, withApiErrorHandling } from "@/lib/http/response";
import { createAdminAuthDependencies } from "@/lib/modules/auth/admin-dependencies";
import { requireAdminSession } from "@/lib/modules/auth/admin-session";
import { assertAdminPermission } from "@/lib/modules/auth/permissions";
import { createMerchantServiceDependencies } from "@/lib/modules/merchants/dependencies";
import { listMerchantsForAdmin } from "@/lib/modules/merchants/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = withApiErrorHandling(async (request, requestId) => {
  const session = await requireAdminSession(
    request,
    createAdminAuthDependencies(),
  );
  assertAdminPermission(session.admin.adminRole, "merchant:review");

  const merchants = await listMerchantsForAdmin(
    createMerchantServiceDependencies(),
  );

  return jsonOk({ merchants }, requestId);
});

import { jsonOk, withApiErrorHandling } from "@/lib/http/response";
import { createAdminAuthDependencies } from "@/lib/modules/auth/admin-dependencies";
import { requireAdminSession } from "@/lib/modules/auth/admin-session";
import { assertAdminPermission } from "@/lib/modules/auth/permissions";
import { createDeliveryServiceDependencies } from "@/lib/modules/delivery/dependencies";
import { listCouriers } from "@/lib/modules/delivery/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = withApiErrorHandling(async (request, requestId) => {
  const session = await requireAdminSession(
    request,
    createAdminAuthDependencies(),
  );
  assertAdminPermission(session.admin.adminRole, "courier:review");

  const couriers = await listCouriers(createDeliveryServiceDependencies());

  return jsonOk({ couriers }, requestId);
});

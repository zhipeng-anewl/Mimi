import { jsonOk, withApiErrorHandling } from "@/lib/http/response";
import { createMerchantServiceDependencies } from "@/lib/modules/merchants/dependencies";
import { getMerchantDashboard } from "@/lib/modules/merchants/service";
import { requireMerchantSession } from "@/lib/modules/merchants/session";
import { createOrderServiceDependencies } from "@/lib/modules/orders/dependencies";
import {
  countMerchantPendingAcceptance,
  getMerchantDailyStats,
} from "@/lib/modules/orders/service";
import { logPerf } from "@/lib/shared/perf";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = withApiErrorHandling(async (request, requestId) => {
  const deps = createMerchantServiceDependencies();
  const { merchantContext } = await requireMerchantSession(request, deps);
  const orderDeps = createOrderServiceDependencies();
  const merchantId = merchantContext.merchant.id;
  const startedAt = Date.now();

  const [dashboard, pendingAcceptanceCount, dailyStats] = await Promise.all([
    getMerchantDashboard(merchantContext, deps),
    countMerchantPendingAcceptance(merchantId, orderDeps),
    getMerchantDailyStats(merchantId, orderDeps),
  ]);

  logPerf("merchant.dashboard.queries", startedAt);

  return jsonOk(
    {
      ...dashboard,
      ...dailyStats,
      pendingAcceptanceCount,
      staffRole: merchantContext.staff.role,
    },
    requestId,
  );
});

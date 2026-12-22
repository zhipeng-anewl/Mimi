import { jsonOk, withApiErrorHandling } from "@/lib/http/response";
import { createMerchantServiceDependencies } from "@/lib/modules/merchants/dependencies";
import { listActiveMerchants } from "@/lib/modules/merchants/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = withApiErrorHandling(async (_request, requestId) => {
  const merchants = await listActiveMerchants(
    createMerchantServiceDependencies(),
  );

  return jsonOk({ merchants }, requestId);
});

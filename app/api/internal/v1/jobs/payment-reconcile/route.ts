import { verifyJobSignature } from "@/lib/http/job-signature";
import { jsonOk, withApiErrorHandling } from "@/lib/http/response";
import { createPaymentsServiceDependencies } from "@/lib/modules/payments/dependencies";
import { reconcilePayments } from "@/lib/modules/payments/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = withApiErrorHandling(async (request, requestId) => {
  const rawBody = await request.text();
  verifyJobSignature(request, rawBody);

  const result = await reconcilePayments(createPaymentsServiceDependencies());

  return jsonOk(result, requestId);
});

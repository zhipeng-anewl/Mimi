import { verifyJobSignature } from "@/lib/http/job-signature";
import { jsonOk, withApiErrorHandling } from "@/lib/http/response";
import { createDeliveryServiceDependencies } from "@/lib/modules/delivery/dependencies";
import { expireAvailableTasks } from "@/lib/modules/delivery/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = withApiErrorHandling(async (request, requestId) => {
  const rawBody = await request.text();
  verifyJobSignature(request, rawBody);

  const expired = await expireAvailableTasks(
    createDeliveryServiceDependencies(),
  );

  return jsonOk({ expired }, requestId);
});

import { jsonOk, withApiErrorHandling } from "@/lib/http/response";
import { createUserAuthDependencies } from "@/lib/modules/auth/user-dependencies";
import { requireUserSession } from "@/lib/modules/auth/user-session";
import { createMerchantServiceDependencies } from "@/lib/modules/merchants/dependencies";
import { getMerchantApplicationForUser } from "@/lib/modules/merchants/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = withApiErrorHandling(async (request, requestId) => {
  const session = await requireUserSession(
    request,
    createUserAuthDependencies(),
  );
  const merchant = await getMerchantApplicationForUser(
    session.userId,
    createMerchantServiceDependencies(),
  );

  return jsonOk({ merchant }, requestId);
});

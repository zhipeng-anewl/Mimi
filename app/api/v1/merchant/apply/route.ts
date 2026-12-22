import { z } from "zod";

import { jsonOk, withApiErrorHandling } from "@/lib/http/response";
import { parseJsonBody } from "@/lib/http/validation";
import { createUserAuthDependencies } from "@/lib/modules/auth/user-dependencies";
import { requireUserSession } from "@/lib/modules/auth/user-session";
import { createMerchantServiceDependencies } from "@/lib/modules/merchants/dependencies";
import { applyMerchant } from "@/lib/modules/merchants/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const applySchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(2_000).optional(),
  contactPhone: z.string().trim().regex(/^1[3-9]\d{9}$/),
  pickupPointId: z.string().uuid().optional(),
});

export const POST = withApiErrorHandling(async (request, requestId) => {
  const body = await parseJsonBody(request, applySchema);
  const session = await requireUserSession(
    request,
    createUserAuthDependencies(),
  );
  const merchant = await applyMerchant(
    session.userId,
    body,
    createMerchantServiceDependencies(),
  );

  return jsonOk({ merchant }, requestId);
});

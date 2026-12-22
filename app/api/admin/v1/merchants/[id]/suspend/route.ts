import { z } from "zod";

import {
  jsonOk,
  withApiErrorHandlingContext,
} from "@/lib/http/response";
import { readRequestMeta } from "@/lib/http/request-meta";
import { parseJsonBody } from "@/lib/http/validation";
import { createAdminAuthDependencies } from "@/lib/modules/auth/admin-dependencies";
import { requireAdminSession } from "@/lib/modules/auth/admin-session";
import {
  assertRecentReauth,
  verifyAdminCsrf,
} from "@/lib/modules/auth/admin-service";
import { assertAdminPermission } from "@/lib/modules/auth/permissions";
import { createMerchantServiceDependencies } from "@/lib/modules/merchants/dependencies";
import { suspendMerchant } from "@/lib/modules/merchants/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  readonly params: Promise<{ id: string }>;
}

const suspendSchema = z.object({
  reason: z.string().trim().max(500).optional(),
});

export const POST = withApiErrorHandlingContext<RouteContext>(
  async (request, requestId, context) => {
    const { id } = await context.params;
    const merchantId = z.string().uuid().parse(id);
    const body = await parseJsonBody(request, suspendSchema);
    const deps = createAdminAuthDependencies();
    const session = await requireAdminSession(request, deps);

    assertAdminPermission(session.admin.adminRole, "merchant:review");
    verifyAdminCsrf(session, request);
    assertRecentReauth(session, deps);

    const meta = readRequestMeta(request);
    await suspendMerchant(merchantId, createMerchantServiceDependencies(), {
      actorId: session.userId,
      actorRole: "admin",
      action: "merchant.suspend",
      resourceType: "merchant",
      resourceId: merchantId,
      reasonCode: "merchant_suspend",
      reasonText: body.reason,
      requestId,
      sessionId: session.id,
      ipHash: meta.ipHash,
    });

    return jsonOk({ suspended: true }, requestId);
  },
);

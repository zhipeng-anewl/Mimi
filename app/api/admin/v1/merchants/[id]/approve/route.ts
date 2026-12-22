import { z } from "zod";

import {
  jsonOk,
  withApiErrorHandlingContext,
} from "@/lib/http/response";
import { readRequestMeta } from "@/lib/http/request-meta";
import { createAdminAuthDependencies } from "@/lib/modules/auth/admin-dependencies";
import { requireAdminSession } from "@/lib/modules/auth/admin-session";
import {
  assertRecentReauth,
  verifyAdminCsrf,
} from "@/lib/modules/auth/admin-service";
import { assertAdminPermission } from "@/lib/modules/auth/permissions";
import { createMerchantServiceDependencies } from "@/lib/modules/merchants/dependencies";
import { approveMerchant } from "@/lib/modules/merchants/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  readonly params: Promise<{ id: string }>;
}

export const POST = withApiErrorHandlingContext<RouteContext>(
  async (request, requestId, context) => {
    const { id } = await context.params;
    const merchantId = z.string().uuid().parse(id);
    const deps = createAdminAuthDependencies();
    const session = await requireAdminSession(request, deps);

    assertAdminPermission(session.admin.adminRole, "merchant:review");
    verifyAdminCsrf(session, request);
    assertRecentReauth(session, deps);

    const meta = readRequestMeta(request);
    await approveMerchant(merchantId, createMerchantServiceDependencies(), {
      actorId: session.userId,
      actorRole: "admin",
      action: "merchant.approve",
      resourceType: "merchant",
      resourceId: merchantId,
      reasonCode: "merchant_review",
      requestId,
      sessionId: session.id,
      ipHash: meta.ipHash,
    });

    return jsonOk({ approved: true }, requestId);
  },
);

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
import { createDeliveryServiceDependencies } from "@/lib/modules/delivery/dependencies";
import { suspendCourier } from "@/lib/modules/delivery/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  readonly params: Promise<{ id: string }>;
}

export const POST = withApiErrorHandlingContext<RouteContext>(
  async (request, requestId, context) => {
    const { id } = await context.params;
    const courierId = z.string().uuid().parse(id);
    const deps = createAdminAuthDependencies();
    const session = await requireAdminSession(request, deps);

    assertAdminPermission(session.admin.adminRole, "courier:review");
    verifyAdminCsrf(session, request);
    assertRecentReauth(session, deps);

    const meta = readRequestMeta(request);
    await suspendCourier(
      courierId,
      session.userId,
      createDeliveryServiceDependencies(),
      {
        actorId: session.userId,
        actorRole: "admin",
        action: "courier.suspend",
        resourceType: "courier_profile",
        resourceId: courierId,
        reasonCode: "courier_suspend",
        requestId,
        sessionId: session.id,
        ipHash: meta.ipHash,
      },
    );

    return jsonOk({ suspended: true }, requestId);
  },
);

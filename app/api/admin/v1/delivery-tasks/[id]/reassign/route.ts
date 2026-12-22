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
import { getConfigService } from "@/lib/modules/config/singleton";
import { createDeliveryServiceDependencies } from "@/lib/modules/delivery/dependencies";
import { reassignTask } from "@/lib/modules/delivery/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  readonly params: Promise<{ id: string }>;
}

const reassignSchema = z.object({
  reason: z.string().trim().max(500).optional(),
});

export const POST = withApiErrorHandlingContext<RouteContext>(
  async (request, requestId, context) => {
    const { id } = await context.params;
    const taskId = z.string().uuid().parse(id);
    const body = await parseJsonBody(request, reassignSchema);
    const deps = createAdminAuthDependencies();
    const session = await requireAdminSession(request, deps);

    assertAdminPermission(session.admin.adminRole, "delivery:manage");
    verifyAdminCsrf(session, request);
    assertRecentReauth(session, deps);

    const availableMinutes = await getConfigService().get(
      "delivery.task_available_timeout_minutes",
    );
    const meta = readRequestMeta(request);
    const task = await reassignTask(
      taskId,
      body.reason ?? "管理员改派",
      availableMinutes,
      createDeliveryServiceDependencies(),
      {
        actorId: session.userId,
        actorRole: "admin",
        action: "delivery_task.reassign",
        resourceType: "delivery_task",
        resourceId: taskId,
        reasonCode: "delivery_reassign",
        reasonText: body.reason,
        requestId,
        sessionId: session.id,
        ipHash: meta.ipHash,
      },
    );

    return jsonOk({ task }, requestId);
  },
);

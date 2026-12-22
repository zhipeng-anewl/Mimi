import { z } from "zod";

import {
  jsonOk,
  withApiErrorHandlingContext,
} from "@/lib/http/response";
import { createUserAuthDependencies } from "@/lib/modules/auth/user-dependencies";
import { requireUserSession } from "@/lib/modules/auth/user-session";
import { assertUserActiveRole } from "@/lib/modules/auth/user-service";
import { createDeliveryServiceDependencies } from "@/lib/modules/delivery/dependencies";
import { startDelivery } from "@/lib/modules/delivery/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  readonly params: Promise<{ id: string }>;
}

export const POST = withApiErrorHandlingContext<RouteContext>(
  async (request, requestId, context) => {
    const { id } = await context.params;
    const taskId = z.string().uuid().parse(id);
    const session = await requireUserSession(
      request,
      createUserAuthDependencies(),
    );
    assertUserActiveRole(session, "courier");

    const task = await startDelivery(
      "courier",
      session.userId,
      taskId,
      createDeliveryServiceDependencies(),
    );

    return jsonOk({ task }, requestId);
  },
);

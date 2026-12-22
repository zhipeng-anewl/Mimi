import { z } from "zod";

import {
  jsonOk,
  withApiErrorHandlingContext,
} from "@/lib/http/response";
import { parseJsonBody } from "@/lib/http/validation";
import { createUserAuthDependencies } from "@/lib/modules/auth/user-dependencies";
import { requireUserSession } from "@/lib/modules/auth/user-session";
import { assertUserActiveRole } from "@/lib/modules/auth/user-service";
import { createDeliveryServiceDependencies } from "@/lib/modules/delivery/dependencies";
import { reportIssue } from "@/lib/modules/delivery/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  readonly params: Promise<{ id: string }>;
}

const issueSchema = z.object({
  type: z.string().trim().min(1).max(40),
  description: z.string().trim().max(1000),
});

export const POST = withApiErrorHandlingContext<RouteContext>(
  async (request, requestId, context) => {
    const { id } = await context.params;
    const taskId = z.string().uuid().parse(id);
    const body = await parseJsonBody(request, issueSchema);
    const session = await requireUserSession(
      request,
      createUserAuthDependencies(),
    );
    assertUserActiveRole(session, "courier");

    const task = await reportIssue(
      session.userId,
      taskId,
      body,
      createDeliveryServiceDependencies(),
    );

    return jsonOk({ task }, requestId);
  },
);

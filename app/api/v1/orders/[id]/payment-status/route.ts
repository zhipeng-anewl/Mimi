import { z } from "zod";

import {
  jsonOk,
  withApiErrorHandlingContext,
} from "@/lib/http/response";
import { createUserAuthDependencies } from "@/lib/modules/auth/user-dependencies";
import { requireUserSession } from "@/lib/modules/auth/user-session";
import { assertUserActiveRole } from "@/lib/modules/auth/user-service";
import { createPaymentsServiceDependencies } from "@/lib/modules/payments/dependencies";
import { getPaymentStatus } from "@/lib/modules/payments/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  readonly params: Promise<{ id: string }>;
}

export const GET = withApiErrorHandlingContext<RouteContext>(
  async (request, requestId, context) => {
    const { id } = await context.params;
    const orderId = z.string().uuid().parse(id);
    const session = await requireUserSession(
      request,
      createUserAuthDependencies(),
    );
    assertUserActiveRole(session, "customer");

    const status = await getPaymentStatus(
      session.userId,
      orderId,
      createPaymentsServiceDependencies(),
    );

    return jsonOk({ status }, requestId);
  },
);

import { z } from "zod";

import {
  jsonOk,
  withApiErrorHandlingContext,
} from "@/lib/http/response";
import { createAddressServiceDependencies } from "@/lib/modules/addresses/dependencies";
import { setDefaultAddress } from "@/lib/modules/addresses/service";
import { createUserAuthDependencies } from "@/lib/modules/auth/user-dependencies";
import { requireUserSession } from "@/lib/modules/auth/user-session";
import { assertUserActiveRole } from "@/lib/modules/auth/user-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  readonly params: Promise<{ id: string }>;
}

export const POST = withApiErrorHandlingContext<RouteContext>(
  async (request, requestId, context) => {
    const { id } = await context.params;
    const addressId = z.string().uuid().parse(id);
    const session = await requireUserSession(
      request,
      createUserAuthDependencies(),
    );
    assertUserActiveRole(session, "customer");

    const address = await setDefaultAddress(
      session.userId,
      addressId,
      createAddressServiceDependencies(),
    );

    return jsonOk({ address }, requestId);
  },
);

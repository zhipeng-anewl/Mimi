import { z } from "zod";

import { jsonOk, withApiErrorHandling } from "@/lib/http/response";
import { parseJsonBody } from "@/lib/http/validation";
import { createAddressServiceDependencies } from "@/lib/modules/addresses/dependencies";
import {
  createAddress,
  listAddresses,
} from "@/lib/modules/addresses/service";
import { createUserAuthDependencies } from "@/lib/modules/auth/user-dependencies";
import { requireUserSession } from "@/lib/modules/auth/user-session";
import { assertUserActiveRole } from "@/lib/modules/auth/user-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const addressCreateSchema = z.object({
  buildingId: z.string().uuid(),
  floor: z.number().int().min(1).max(7),
  room: z.string().trim().length(3),
  contactName: z.string().trim().min(1).max(80),
  phone: z.string().trim().regex(/^1[3-9]\d{9}$/),
  isDefault: z.boolean().default(false),
});

export const GET = withApiErrorHandling(async (request, requestId) => {
  const session = await requireUserSession(
    request,
    createUserAuthDependencies(),
  );
  assertUserActiveRole(session, "customer");

  const addresses = await listAddresses(
    session.userId,
    createAddressServiceDependencies(),
  );

  return jsonOk({ addresses }, requestId);
});

export const POST = withApiErrorHandling(async (request, requestId) => {
  const body = await parseJsonBody(request, addressCreateSchema);
  const session = await requireUserSession(
    request,
    createUserAuthDependencies(),
  );
  assertUserActiveRole(session, "customer");

  const address = await createAddress(
    session.userId,
    body,
    createAddressServiceDependencies(),
  );

  return jsonOk({ address }, requestId);
});

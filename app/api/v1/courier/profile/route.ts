import { z } from "zod";

import { jsonOk, withApiErrorHandling } from "@/lib/http/response";
import { parseJsonBody } from "@/lib/http/validation";
import { createUserAuthDependencies } from "@/lib/modules/auth/user-dependencies";
import { requireUserSession } from "@/lib/modules/auth/user-session";
import { assertUserActiveRole } from "@/lib/modules/auth/user-service";
import { createDeliveryServiceDependencies } from "@/lib/modules/delivery/dependencies";
import { getCourierProfile, setAvailability } from "@/lib/modules/delivery/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const availabilitySchema = z.object({ online: z.boolean() });

export const GET = withApiErrorHandling(async (request, requestId) => {
  const session = await requireUserSession(
    request,
    createUserAuthDependencies(),
  );
  assertUserActiveRole(session, "courier");

  const courier = await getCourierProfile(
    session.userId,
    createDeliveryServiceDependencies(),
  );

  return jsonOk({ courier }, requestId);
});

export const PATCH = withApiErrorHandling(async (request, requestId) => {
  const body = await parseJsonBody(request, availabilitySchema);
  const session = await requireUserSession(
    request,
    createUserAuthDependencies(),
  );
  assertUserActiveRole(session, "courier");

  const courier = await setAvailability(
    session.userId,
    body.online,
    createDeliveryServiceDependencies(),
  );

  return jsonOk({ courier }, requestId);
});

// 微信小程序 wx.request 不支持 PATCH。
export const PUT = PATCH;

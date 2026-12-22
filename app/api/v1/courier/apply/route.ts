import { z } from "zod";

import { jsonOk, withApiErrorHandling } from "@/lib/http/response";
import { parseJsonBody } from "@/lib/http/validation";
import { createUserAuthDependencies } from "@/lib/modules/auth/user-dependencies";
import { requireUserSession } from "@/lib/modules/auth/user-session";
import { createDeliveryServiceDependencies } from "@/lib/modules/delivery/dependencies";
import { applyCourier } from "@/lib/modules/delivery/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const applyCourierSchema = z.object({
  realName: z.string().trim().min(1).max(50),
  phone: z.string().trim().min(6).max(20),
  studentNo: z.string().trim().min(1).max(40),
  school: z.string().trim().min(1).max(100),
  college: z.string().trim().min(1).max(100),
  major: z.string().trim().min(1).max(100),
});

export const POST = withApiErrorHandling(async (request, requestId) => {
  const session = await requireUserSession(
    request,
    createUserAuthDependencies(),
  );
  const input = await parseJsonBody(request, applyCourierSchema);
  const courier = await applyCourier(
    session.userId,
    input,
    createDeliveryServiceDependencies(),
  );

  return jsonOk({ courier }, requestId);
});

import { z } from "zod";

import { jsonOk, withApiErrorHandling } from "@/lib/http/response";
import { parseJsonBody } from "@/lib/http/validation";
import { createAdminAuthDependencies } from "@/lib/modules/auth/admin-dependencies";
import { requireAdminSession } from "@/lib/modules/auth/admin-session";
import {
  reauthenticateAdmin,
  verifyAdminCsrf,
} from "@/lib/modules/auth/admin-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const reauthSchema = z.object({
  password: z.string().min(1).max(256),
  totpCode: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "请输入 6 位动态验证码"),
});

export const POST = withApiErrorHandling(async (request, requestId) => {
  const body = await parseJsonBody(request, reauthSchema);
  const deps = createAdminAuthDependencies();
  const session = await requireAdminSession(request, deps);

  verifyAdminCsrf(session, request);

  const reauthenticatedAt = await reauthenticateAdmin(session, body, deps);

  return jsonOk(
    { reauthenticatedAt: reauthenticatedAt.toISOString() },
    requestId,
  );
});

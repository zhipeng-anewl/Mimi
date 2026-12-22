import { z } from "zod";

import { jsonOk, withApiErrorHandling } from "@/lib/http/response";
import { readRequestMeta } from "@/lib/http/request-meta";
import { parseJsonBody } from "@/lib/http/validation";
import { createUserAuthDependencies } from "@/lib/modules/auth/user-dependencies";
import { toPublicUserLogin } from "@/lib/modules/auth/user-public";
import { loginWithWechat } from "@/lib/modules/auth/user-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const loginSchema = z.object({
  code: z.string().trim().min(1).max(256),
  agreementVersion: z.string().trim().min(1).max(40),
});

export const POST = withApiErrorHandling(async (request, requestId) => {
  const body = await parseJsonBody(request, loginSchema);
  const meta = readRequestMeta(request);
  const result = await loginWithWechat(
    { ...body, ipHash: meta.ipHash },
    createUserAuthDependencies(),
  );

  return jsonOk(toPublicUserLogin(result), requestId);
});

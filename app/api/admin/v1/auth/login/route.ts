import { z } from "zod";

import { getServerEnv } from "@/lib/env";
import { jsonOk, withApiErrorHandling } from "@/lib/http/response";
import { parseJsonBody } from "@/lib/http/validation";
import { createAdminAuthDependencies } from "@/lib/modules/auth/admin-dependencies";
import { toPublicAdmin } from "@/lib/modules/auth/admin-public";
import { loginAdmin } from "@/lib/modules/auth/admin-service";
import { ADMIN_SESSION_COOKIE } from "@/lib/modules/auth/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const loginSchema = z.object({
  username: z.string().trim().min(1).max(64),
  password: z.string().min(1).max(256),
  totpCode: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "请输入 6 位动态验证码"),
});

export const POST = withApiErrorHandling(async (request, requestId) => {
  const body = await parseJsonBody(request, loginSchema);
  const result = await loginAdmin(body, createAdminAuthDependencies());
  const response = jsonOk(
    {
      admin: toPublicAdmin(result.admin),
      expiresAt: result.expiresAt.toISOString(),
      csrfToken: result.csrfToken,
    },
    requestId,
  );

  response.cookies.set({
    name: ADMIN_SESSION_COOKIE,
    value: result.token,
    httpOnly: true,
    secure: getServerEnv().NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    expires: result.expiresAt,
  });

  return response;
});

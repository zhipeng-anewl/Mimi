import { z } from "zod";

import { jsonOk, withApiErrorHandling } from "@/lib/http/response";
import { readRequestMeta } from "@/lib/http/request-meta";
import { parseJsonBody } from "@/lib/http/validation";
import { createAdminAuthDependencies } from "@/lib/modules/auth/admin-dependencies";
import { requireAdminSession } from "@/lib/modules/auth/admin-session";
import {
  assertRecentReauth,
  verifyAdminCsrf,
} from "@/lib/modules/auth/admin-service";
import { assertAdminPermission } from "@/lib/modules/auth/permissions";
import {
  listPlatformSettingViews,
  updatePlatformSettingView,
} from "@/lib/modules/config/admin-service";
import {
  CONFIG_DEFINITIONS,
  type ConfigKey,
} from "@/lib/modules/config/defaults";
import { DomainError } from "@/lib/shared/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const updateSchema = z.object({
  key: z.string().min(1).max(80),
  value: z.unknown(),
  expectedVersion: z.number().int().min(0),
});

function isConfigKey(value: string): value is ConfigKey {
  return Object.hasOwn(CONFIG_DEFINITIONS, value);
}

export const GET = withApiErrorHandling(async (request, requestId) => {
  const session = await requireAdminSession(
    request,
    createAdminAuthDependencies(),
  );
  assertAdminPermission(session.admin.adminRole, "config:read");

  return jsonOk({ settings: await listPlatformSettingViews() }, requestId);
});

export const PATCH = withApiErrorHandling(async (request, requestId) => {
  const body = await parseJsonBody(request, updateSchema);

  if (!isConfigKey(body.key)) {
    throw new DomainError("UNKNOWN_CONFIG_KEY", "未知配置项", 400);
  }

  const deps = createAdminAuthDependencies();
  const session = await requireAdminSession(request, deps);

  assertAdminPermission(session.admin.adminRole, "config:write");
  verifyAdminCsrf(session, request);
  assertRecentReauth(session, deps);

  const meta = readRequestMeta(request);
  const setting = await updatePlatformSettingView({
    key: body.key,
    value: body.value,
    expectedVersion: body.expectedVersion,
    updatedBy: session.userId,
    requestId,
    sessionId: session.id,
    ipHash: meta.ipHash,
  });

  return jsonOk({ setting }, requestId);
});

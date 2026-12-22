import { z } from "zod";

import { jsonOk, withApiErrorHandling } from "@/lib/http/response";
import { readRequestMeta } from "@/lib/http/request-meta";
import { parseJsonBody } from "@/lib/http/validation";
import { writeAuditLog } from "@/lib/modules/audit/audit-log";
import { createAdminAuthDependencies } from "@/lib/modules/auth/admin-dependencies";
import { requireAdminSession } from "@/lib/modules/auth/admin-session";
import {
  changeAdminPassword,
  verifyAdminCsrf,
} from "@/lib/modules/auth/admin-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const passwordSchema = z.object({
  currentPassword: z.string().min(1).max(256),
  newPassword: z.string().min(12).max(256),
});

export const POST = withApiErrorHandling(async (request, requestId) => {
  const body = await parseJsonBody(request, passwordSchema);
  const deps = createAdminAuthDependencies();
  const session = await requireAdminSession(request, deps);

  verifyAdminCsrf(session, request);
  await changeAdminPassword(session, body, deps);

  const meta = readRequestMeta(request);
  const audit = {
    actorId: session.userId,
    actorRole: "admin" as const,
    action: "admin.password.change",
    resourceType: "admin_credential",
    resourceId: session.admin.id,
    reasonCode: "password_change",
    beforeData: { mustChangePassword: session.admin.mustChangePassword },
    afterData: { mustChangePassword: false },
    requestId,
    sessionId: session.id,
    ipHash: meta.ipHash,
  };

  // 改密涉及凭据与会话两类写入，当前仓储未暴露事务上下文，这里采用补偿策略：
  // 失败重试一次；仍失败时输出可恢复日志，不向客户端谎报改密失败（密码已生效）。
  try {
    await writeAuditLog(audit);
  } catch {
    try {
      await writeAuditLog(audit);
    } catch (error) {
      console.error(
        `[audit] CRITICAL admin.password.change failed requestId=${requestId} actorId=${session.userId} resourceId=${session.admin.id}`,
        error instanceof Error ? error.message : error,
      );
    }
  }

  return jsonOk({ passwordChanged: true }, requestId);
});

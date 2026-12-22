import { getDb, type DatabaseTransaction } from "@/lib/db/client";
import { auditLogs } from "@/lib/db/schema";
import type { AuditActorRole } from "@/lib/db/schema/enums";

export interface AuditLogInput {
  readonly actorId: string | null;
  readonly actorRole: AuditActorRole;
  readonly action: string;
  readonly resourceType: string;
  readonly resourceId: string | null;
  readonly reasonCode?: string;
  readonly reasonText?: string;
  readonly beforeData?: unknown;
  readonly afterData?: unknown;
  readonly requestId: string;
  readonly sessionId: string | null;
  readonly ipHash: string | null;
}

/**
 * 在调用方事务内写入审计日志，保证业务动作与审计同时提交或同时回滚。
 * 跨模块编排时由应用服务把事务上下文传进来。
 */
export async function writeAuditLogWithTx(
  tx: DatabaseTransaction,
  input: AuditLogInput,
): Promise<void> {
  await tx.insert(auditLogs).values({
    actorId: input.actorId,
    actorRole: input.actorRole,
    action: input.action,
    resourceType: input.resourceType,
    resourceId: input.resourceId,
    reasonCode: input.reasonCode ?? null,
    reasonText: input.reasonText ?? null,
    beforeData: input.beforeData ?? null,
    afterData: input.afterData ?? null,
    requestId: input.requestId,
    sessionId: input.sessionId,
    ipHash: input.ipHash,
  });
}

export async function writeAuditLog(input: AuditLogInput): Promise<void> {
  await getDb().transaction(async (tx) => {
    await writeAuditLogWithTx(tx, input);
  });
}

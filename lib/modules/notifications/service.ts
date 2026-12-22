import { getDb } from "@/lib/db/client";
import { notifications } from "@/lib/db/schema";
import type { UserRole } from "@/lib/db/schema/enums";

export interface InAppNotificationTarget {
  readonly userId: string;
  readonly role: UserRole;
}

export interface InAppNotificationInput {
  readonly targets: readonly InAppNotificationTarget[];
  readonly templateKey: string;
  readonly dedupeKey: string;
  readonly payload: Record<string, unknown>;
}

/**
 * 应用内通知是状态可见性的兜底渠道：写入即视为已送达应用内列表，
 * 不依赖微信订阅消息授权。重复投递由 (user_id, dedupe_key) 唯一约束吸收。
 */
export async function notifyInApp(
  input: InAppNotificationInput,
): Promise<void> {
  if (input.targets.length === 0) {
    return;
  }

  const now = new Date();

  await getDb()
    .insert(notifications)
    .values(
      input.targets.map((target) => ({
        userId: target.userId,
        role: target.role,
        templateKey: input.templateKey,
        templateVersion: 1,
        channel: "in_app" as const,
        dedupeKey: `${input.dedupeKey}:${target.userId}`,
        payload: input.payload,
        status: "sent" as const,
        sentAt: now,
      })),
    )
    .onConflictDoNothing();
}

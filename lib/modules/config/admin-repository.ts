import { and, eq } from "drizzle-orm";

import { getDb } from "@/lib/db/client";
import { auditLogs, platformSettings } from "@/lib/db/schema";
import type { ConfigValueType } from "@/lib/db/schema/enums";
import { DomainError } from "@/lib/shared/errors";

import { CONFIG_DEFINITIONS, type ConfigKey } from "./defaults";

export interface PlatformSettingRow {
  readonly key: string;
  readonly value: unknown;
  readonly valueType: ConfigValueType;
  readonly description: string;
  readonly version: number;
  readonly updatedBy: string | null;
  readonly updatedAt: Date;
}

export interface UpdatePlatformSettingInput {
  readonly key: ConfigKey;
  readonly value: unknown;
  readonly expectedVersion: number;
  readonly updatedBy: string;
  readonly requestId: string;
  readonly sessionId: string;
  readonly ipHash: string | null;
}

function mapRow(row: typeof platformSettings.$inferSelect): PlatformSettingRow {
  return {
    key: row.key,
    value: row.value,
    valueType: row.valueType as ConfigValueType,
    description: row.description,
    version: row.version,
    updatedBy: row.updatedBy,
    updatedAt: row.updatedAt,
  };
}

export async function listPlatformSettings(): Promise<PlatformSettingRow[]> {
  const rows = await getDb().select().from(platformSettings);
  return rows.map(mapRow);
}

export async function updatePlatformSetting(
  input: UpdatePlatformSettingInput,
): Promise<PlatformSettingRow> {
  const definition = CONFIG_DEFINITIONS[input.key];
  const db = getDb();

  return db.transaction(async (tx) => {
    const currentRows = await tx
      .select()
      .from(platformSettings)
      .where(eq(platformSettings.key, input.key))
      .for("update");
    const current = currentRows[0];

    if (current === undefined) {
      if (input.expectedVersion !== 0) {
        throw new DomainError(
          "STATE_CONFLICT",
          "配置项尚未创建，expectedVersion 应为 0",
          409,
        );
      }

      const inserted = await tx
        .insert(platformSettings)
        .values({
          key: input.key,
          value: input.value,
          valueType: definition.valueType,
          description: definition.description,
          version: 1,
          updatedBy: input.updatedBy,
          updatedAt: new Date(),
        })
        .returning();

      const row = inserted[0];

      if (row === undefined) {
        throw new Error("配置写入失败");
      }

      await tx.insert(auditLogs).values({
        actorId: input.updatedBy,
        actorRole: "admin",
        action: "platform_setting.create",
        resourceType: "platform_setting",
        resourceId: input.key,
        reasonCode: "config_update",
        beforeData: null,
        afterData: { value: input.value, version: 1 },
        requestId: input.requestId,
        sessionId: input.sessionId,
        ipHash: input.ipHash,
      });

      return mapRow(row);
    }

    if (current.version !== input.expectedVersion) {
      throw new DomainError(
        "STATE_CONFLICT",
        "配置已被其他管理员修改，请刷新后重试",
        409,
      );
    }

    const nextVersion = current.version + 1;
    const updated = await tx
      .update(platformSettings)
      .set({
        value: input.value,
        valueType: definition.valueType,
        description: definition.description,
        version: nextVersion,
        updatedBy: input.updatedBy,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(platformSettings.key, input.key),
          eq(platformSettings.version, input.expectedVersion),
        ),
      )
      .returning();
    const row = updated[0];

    if (row === undefined) {
      throw new DomainError(
        "STATE_CONFLICT",
        "配置已被其他管理员修改，请刷新后重试",
        409,
      );
    }

    await tx.insert(auditLogs).values({
      actorId: input.updatedBy,
      actorRole: "admin",
      action: "platform_setting.update",
      resourceType: "platform_setting",
      resourceId: input.key,
      reasonCode: "config_update",
      beforeData: { value: current.value, version: current.version },
      afterData: { value: input.value, version: nextVersion },
      requestId: input.requestId,
      sessionId: input.sessionId,
      ipHash: input.ipHash,
    });

    return mapRow(row);
  });
}

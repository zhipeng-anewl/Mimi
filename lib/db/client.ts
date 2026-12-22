import type { ExtractTablesWithRelations } from "drizzle-orm";
import type { PgTransaction } from "drizzle-orm/pg-core";
import {
  drizzle,
  type PostgresJsDatabase,
  type PostgresJsQueryResultHKT,
} from "drizzle-orm/postgres-js";
import postgres from "postgres";

import { requireEnvString } from "@/lib/env";

import * as schema from "./schema";

export type Database = PostgresJsDatabase<typeof schema>;

/** 事务上下文：用于跨模块在同一事务内写入（例如业务动作 + 审计）。 */
export type DatabaseTransaction = PgTransaction<
  PostgresJsQueryResultHKT,
  typeof schema,
  ExtractTablesWithRelations<typeof schema>
>;

interface DatabaseGlobal {
  configVersion?: number;
  client?: ReturnType<typeof postgres>;
  db?: Database;
}

/**
 * 连接参数版本。调整下方 postgres 选项时递增，
 * 让开发环境（globalThis 缓存跨模块重载保留）丢弃旧连接池，无需重启 dev server。
 */
const CLIENT_CONFIG_VERSION = 2;

const globalForDatabase = globalThis as typeof globalThis & {
  __mimiDatabase?: DatabaseGlobal;
};

export function getDb(): Database {
  const existing = globalForDatabase.__mimiDatabase;

  if (
    existing?.db !== undefined &&
    existing.configVersion === CLIENT_CONFIG_VERSION
  ) {
    return existing.db;
  }

  if (existing?.client !== undefined) {
    void existing.client.end({ timeout: 5 }).catch(() => undefined);
  }

  const client = postgres(requireEnvString("DATABASE_URL"), {
    // Neon 在新加坡，单次往返约 105ms；连接建立（TLS + 认证）约 1s。
    // idle_timeout 太短会让页面停顿几十秒后重新握手，表现为「点进去要等一秒」。
    max: 10,
    prepare: false,
    idle_timeout: 300,
    keep_alive: 10_000,
    max_lifetime: 60 * 30,
    connect_timeout: 10,
  });

  const db = drizzle(client, { schema });
  globalForDatabase.__mimiDatabase = {
    configVersion: CLIENT_CONFIG_VERSION,
    client,
    db,
  };

  return db;
}

export async function closeDb(): Promise<void> {
  const existing = globalForDatabase.__mimiDatabase;

  if (existing?.client !== undefined) {
    await existing.client.end({ timeout: 5 });
  }

  globalForDatabase.__mimiDatabase = undefined;
}

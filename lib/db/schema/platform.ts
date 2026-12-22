import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  char,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import {
  AGREEMENT_STATUSES,
  AGREEMENT_TYPES,
  AUDIT_ACTOR_ROLES,
  CONFIG_VALUE_TYPES,
  FILE_BUCKETS,
  FILE_PURPOSES,
  FILE_STATUSES,
  NOTIFICATION_CHANNELS,
  NOTIFICATION_STATUSES,
} from "./enums";
import { inValues } from "./sql-helpers";
import { users } from "./identity";

const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();

export const platformSettings = pgTable(
  "platform_settings",
  {
    key: varchar("key", { length: 80 }).primaryKey(),
    value: jsonb("value").notNull().$type<unknown>(),
    valueType: varchar("value_type", { length: 20 }).notNull(),
    description: text("description").notNull().default(""),
    version: bigint("version", { mode: "number" }).notNull().default(1),
    updatedBy: uuid("updated_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    check(
      "platform_settings_value_type_check",
      inValues(table.valueType, CONFIG_VALUE_TYPES),
    ),
  ],
);

export const featureFlags = pgTable(
  "feature_flags",
  {
    key: varchar("key", { length: 80 }).primaryKey(),
    enabled: boolean("enabled").notNull().default(false),
    description: text("description").notNull().default(""),
    rollout: smallint("rollout").notNull().default(100),
    updatedBy: uuid("updated_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    check(
      "feature_flags_rollout_check",
      sql`${table.rollout} >= 0 AND ${table.rollout} <= 100`,
    ),
  ],
);

export const notificationTemplates = pgTable(
  "notification_templates",
  {
    templateKey: varchar("template_key", { length: 80 }).primaryKey(),
    channel: varchar("channel", { length: 30 }).notNull(),
    wechatTemplateId: varchar("wechat_template_id", { length: 128 }),
    title: varchar("title", { length: 120 }).notNull(),
    bodyTemplate: text("body_template").notNull(),
    version: bigint("version", { mode: "number" }).notNull().default(1),
    enabled: boolean("enabled").notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    check(
      "notification_templates_channel_check",
      inValues(table.channel, NOTIFICATION_CHANNELS),
    ),
    index("notification_templates_channel_idx").on(table.channel),
  ],
);

export const agreementVersions = pgTable(
  "agreement_versions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    agreementType: varchar("agreement_type", { length: 20 }).notNull(),
    version: varchar("version", { length: 40 }).notNull(),
    contentUrl: text("content_url").notNull(),
    status: varchar("status", { length: 20 }).notNull().default("draft"),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    createdBy: uuid("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("agreement_versions_type_version_unique").on(
      table.agreementType,
      table.version,
    ),
    uniqueIndex("agreement_versions_single_published_unique")
      .on(table.agreementType)
      .where(sql`${table.status} = 'published'`),
    check(
      "agreement_versions_type_check",
      inValues(table.agreementType, AGREEMENT_TYPES),
    ),
    check(
      "agreement_versions_status_check",
      inValues(table.status, AGREEMENT_STATUSES),
    ),
  ],
);

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    actorId: uuid("actor_id"),
    actorRole: varchar("actor_role", { length: 20 }).notNull(),
    action: varchar("action", { length: 80 }).notNull(),
    resourceType: varchar("resource_type", { length: 60 }).notNull(),
    resourceId: text("resource_id"),
    reasonCode: varchar("reason_code", { length: 40 }),
    reasonText: text("reason_text"),
    beforeData: jsonb("before_data").$type<unknown>(),
    afterData: jsonb("after_data").$type<unknown>(),
    requestId: varchar("request_id", { length: 80 }),
    sessionId: uuid("session_id"),
    ipHash: text("ip_hash"),
    createdAt: createdAt(),
  },
  (table) => [
    check(
      "audit_logs_actor_role_check",
      inValues(table.actorRole, AUDIT_ACTOR_ROLES),
    ),
    index("audit_logs_actor_idx").on(table.actorId, table.createdAt),
    index("audit_logs_resource_idx").on(table.resourceType, table.resourceId),
    index("audit_logs_created_idx").on(table.createdAt),
  ],
);

export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: varchar("role", { length: 20 }).notNull(),
    templateKey: varchar("template_key", { length: 80 }).notNull(),
    templateVersion: integer("template_version").notNull().default(1),
    channel: varchar("channel", { length: 30 }).notNull().default("in_app"),
    dedupeKey: varchar("dedupe_key", { length: 160 }).notNull(),
    payload: jsonb("payload").notNull().$type<unknown>(),
    status: varchar("status", { length: 20 }).notNull().default("pending"),
    providerMessageId: varchar("provider_message_id", { length: 128 }),
    attemptCount: integer("attempt_count").notNull().default(0),
    lastErrorCode: varchar("last_error_code", { length: 60 }),
    nextRetryAt: timestamp("next_retry_at", { withTimezone: true }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (table) => [
    check(
      "notifications_channel_check",
      inValues(table.channel, NOTIFICATION_CHANNELS),
    ),
    check(
      "notifications_status_check",
      inValues(table.status, NOTIFICATION_STATUSES),
    ),
    uniqueIndex("notifications_user_dedupe_unique").on(
      table.userId,
      table.dedupeKey,
    ),
    index("notifications_user_created_idx").on(table.userId, table.createdAt),
    index("notifications_status_retry_idx").on(table.status, table.nextRetryAt),
  ],
);

export const files = pgTable(
  "files",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    purpose: varchar("purpose", { length: 32 }).notNull(),
    bucket: varchar("bucket", { length: 32 }).notNull(),
    objectKey: text("object_key").notNull().unique(),
    contentType: varchar("content_type", { length: 80 }).notNull(),
    sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
    sha256: char("sha256", { length: 64 }),
    status: varchar("status", { length: 20 }).notNull().default("pending"),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (table) => [
    check("files_purpose_check", inValues(table.purpose, FILE_PURPOSES)),
    check("files_bucket_check", inValues(table.bucket, FILE_BUCKETS)),
    check("files_status_check", inValues(table.status, FILE_STATUSES)),
    check("files_size_check", sql`${table.sizeBytes} >= 0`),
    index("files_owner_purpose_idx").on(table.ownerId, table.purpose),
    index("files_status_idx").on(table.status),
  ],
);

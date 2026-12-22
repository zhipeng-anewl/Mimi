import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  char,
  check,
  index,
  integer,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import {
  ADMIN_ROLES,
  ADMIN_STATUSES,
  AGREEMENT_TYPES,
  SESSION_CLIENTS,
  USER_ROLE_STATUSES,
  USER_ROLES,
  USER_STATUSES,
} from "./enums";
import { inValues } from "./sql-helpers";

const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    displayName: varchar("display_name", { length: 80 }),
    phoneCiphertext: text("phone_ciphertext"),
    phoneIv: text("phone_iv"),
    piiKeyVersion: smallint("pii_key_version").notNull().default(1),
    phoneLast4: char("phone_last4", { length: 4 }),
    status: varchar("status", { length: 20 }).notNull().default("active"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    check("users_status_check", inValues(table.status, USER_STATUSES)),
    index("users_status_idx").on(table.status),
  ],
);

export const wechatIdentities = pgTable(
  "wechat_identities",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    appId: varchar("app_id", { length: 64 }).notNull(),
    openid: varchar("openid", { length: 128 }).notNull(),
    unionid: varchar("unionid", { length: 128 }),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("wechat_identities_app_openid_unique").on(
      table.appId,
      table.openid,
    ),
    index("wechat_identities_user_idx").on(table.userId),
  ],
);

export const userRoles = pgTable(
  "user_roles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    role: varchar("role", { length: 20 }).notNull(),
    status: varchar("status", { length: 20 }).notNull().default("pending"),
    approvedBy: uuid("approved_by").references(() => users.id, {
      onDelete: "set null",
    }),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("user_roles_user_role_unique").on(table.userId, table.role),
    check("user_roles_role_check", inValues(table.role, USER_ROLES)),
    check(
      "user_roles_status_check",
      inValues(table.status, USER_ROLE_STATUSES),
    ),
    index("user_roles_user_status_idx").on(table.userId, table.status),
  ],
);

export const userSessions = pgTable(
  "user_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    activeRole: varchar("active_role", { length: 20 }).notNull(),
    client: varchar("client", { length: 20 }).notNull(),
    csrfTokenHash: text("csrf_token_hash"),
    mfaVerifiedAt: timestamp("mfa_verified_at", { withTimezone: true }),
    lastReauthAt: timestamp("last_reauth_at", { withTimezone: true }),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    revokedReason: varchar("revoked_reason", { length: 40 }),
    createdAt: createdAt(),
  },
  (table) => [
    check("user_sessions_role_check", inValues(table.activeRole, USER_ROLES)),
    check("user_sessions_client_check", inValues(table.client, SESSION_CLIENTS)),
    index("user_sessions_user_idx").on(table.userId),
    index("user_sessions_expiry_idx").on(table.expiresAt),
  ],
);

export const adminCredentials = pgTable(
  "admin_credentials",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: "restrict" }),
    username: varchar("username", { length: 64 }).notNull().unique(),
    passwordHash: text("password_hash").notNull(),
    passwordAlgorithm: varchar("password_algorithm", { length: 20 })
      .notNull()
      .default("argon2id"),
    passwordChangedAt: timestamp("password_changed_at", {
      withTimezone: true,
    })
      .notNull()
      .defaultNow(),
    mustChangePassword: boolean("must_change_password").notNull().default(true),
    totpSecretCiphertext: text("totp_secret_ciphertext"),
    totpSecretIv: text("totp_secret_iv"),
    totpKeyVersion: smallint("totp_key_version").notNull().default(1),
    totpEnabled: boolean("totp_enabled").notNull().default(false),
    lastTotpStep: bigint("last_totp_step", { mode: "number" }),
    adminRole: varchar("admin_role", { length: 20 }).notNull(),
    failedAttempts: integer("failed_attempts").notNull().default(0),
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
    status: varchar("status", { length: 20 }).notNull().default("active"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    check("admin_credentials_role_check", inValues(table.adminRole, ADMIN_ROLES)),
    check(
      "admin_credentials_status_check",
      inValues(table.status, ADMIN_STATUSES),
    ),
    check(
      "admin_credentials_totp_check",
      sql`${table.totpEnabled} = false OR (${table.totpSecretCiphertext} IS NOT NULL AND ${table.totpSecretIv} IS NOT NULL)`,
    ),
    index("admin_credentials_status_idx").on(table.status),
  ],
);

export const userAgreements = pgTable(
  "user_agreements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    agreementType: varchar("agreement_type", { length: 20 }).notNull(),
    version: varchar("version", { length: 40 }).notNull(),
    agreedAt: timestamp("agreed_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    ipHash: text("ip_hash"),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("user_agreements_user_type_version_unique").on(
      table.userId,
      table.agreementType,
      table.version,
    ),
    check(
      "user_agreements_type_check",
      inValues(table.agreementType, AGREEMENT_TYPES),
    ),
    index("user_agreements_user_idx").on(table.userId),
  ],
);

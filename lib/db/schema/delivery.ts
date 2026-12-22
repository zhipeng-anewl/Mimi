import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import {
  COURIER_AVAILABILITY_STATUSES,
  COURIER_STATUSES,
  DELIVERY_ACTOR_TYPES,
  DELIVERY_ASSIGNEE_TYPES,
  DELIVERY_ISSUE_STATUSES,
  DELIVERY_METHODS,
  DELIVERY_PROVIDERS,
  DELIVERY_TASK_STATUSES,
} from "./enums";
import { inValues } from "./sql-helpers";
import { dormBuildings, dormZones, pickupPoints } from "./areas";
import { merchants } from "./merchants";
import { orders } from "./orders";
import { files } from "./platform";
import { users } from "./identity";

const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();

export const courierProfiles = pgTable(
  "courier_profiles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: "cascade" }),
    zoneId: uuid("zone_id")
      .notNull()
      .references(() => dormZones.id, { onDelete: "restrict" }),
    status: varchar("status", { length: 20 }).notNull().default("pending"),
    availabilityStatus: varchar("availability_status", { length: 20 })
      .notNull()
      .default("offline"),
    realName: varchar("real_name", { length: 50 }),
    phone: varchar("phone", { length: 20 }),
    studentNo: varchar("student_no", { length: 40 }),
    school: varchar("school", { length: 100 }),
    college: varchar("college", { length: 100 }),
    major: varchar("major", { length: 100 }),
    activeTaskLimit: integer("active_task_limit"),
    approvedBy: uuid("approved_by").references(() => users.id, {
      onDelete: "set null",
    }),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    lastOnlineAt: timestamp("last_online_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    check(
      "courier_profiles_status_check",
      inValues(table.status, COURIER_STATUSES),
    ),
    check(
      "courier_profiles_availability_check",
      inValues(table.availabilityStatus, COURIER_AVAILABILITY_STATUSES),
    ),
    check(
      "courier_profiles_limit_check",
      sql`${table.activeTaskLimit} IS NULL OR ${table.activeTaskLimit} > 0`,
    ),
    index("courier_profiles_status_idx").on(table.status),
    index("courier_profiles_zone_status_idx").on(table.zoneId, table.status),
  ],
);

export const deliveryTasks = pgTable(
  "delivery_tasks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    attemptNo: integer("attempt_no").notNull().default(1),
    provider: varchar("provider", { length: 20 }).notNull(),
    status: varchar("status", { length: 24 }).notNull().default("available"),
    assigneeType: varchar("assignee_type", { length: 20 }).notNull(),
    courierId: uuid("courier_id").references(() => courierProfiles.id, {
      onDelete: "set null",
    }),
    merchantId: uuid("merchant_id").references(() => merchants.id, {
      onDelete: "set null",
    }),
    pickupPointId: uuid("pickup_point_id").references(() => pickupPoints.id, {
      onDelete: "set null",
    }),
    buildingId: uuid("building_id")
      .notNull()
      .references(() => dormBuildings.id, { onDelete: "restrict" }),
    deliveryMethod: varchar("delivery_method", { length: 20 }).notNull(),
    deliveryFeeCents: bigint("delivery_fee_cents", { mode: "number" })
      .notNull()
      .default(0),
    courierFeeCents: bigint("courier_fee_cents", { mode: "number" }),
    compensationCents: bigint("compensation_cents", { mode: "number" })
      .notNull()
      .default(0),
    distanceM: integer("distance_m"),
    availableAt: timestamp("available_at", { withTimezone: true }),
    availableExpiresAt: timestamp("available_expires_at", {
      withTimezone: true,
    }),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    pickupDeadlineAt: timestamp("pickup_deadline_at", { withTimezone: true }),
    pickedUpAt: timestamp("picked_up_at", { withTimezone: true }),
    deliveryDeadlineAt: timestamp("delivery_deadline_at", {
      withTimezone: true,
    }),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    cancelReasonCode: varchar("cancel_reason_code", { length: 40 }),
    cancelledByType: varchar("cancelled_by_type", { length: 20 }),
    version: integer("version").notNull().default(1),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    check(
      "delivery_tasks_status_check",
      inValues(table.status, DELIVERY_TASK_STATUSES),
    ),
    check(
      "delivery_tasks_provider_check",
      inValues(table.provider, DELIVERY_PROVIDERS),
    ),
    check(
      "delivery_tasks_assignee_check",
      inValues(table.assigneeType, DELIVERY_ASSIGNEE_TYPES),
    ),
    check(
      "delivery_tasks_method_check",
      inValues(table.deliveryMethod, DELIVERY_METHODS),
    ),
    check(
      "delivery_tasks_cancelled_by_check",
      sql`${table.cancelledByType} IS NULL OR ${table.cancelledByType} IN ('customer','merchant','courier','admin','system')`,
    ),
    check("delivery_tasks_attempt_check", sql`${table.attemptNo} > 0`),
    uniqueIndex("delivery_tasks_order_attempt_unique").on(
      table.orderId,
      table.attemptNo,
    ),
    uniqueIndex("delivery_tasks_single_active_unique")
      .on(table.orderId)
      .where(
        sql`${table.status} IN ('available','accepted','picked_up','delivering','issue_pending')`,
      ),
    index("delivery_tasks_status_expires_idx").on(
      table.status,
      table.availableExpiresAt,
    ),
    index("delivery_tasks_courier_status_idx").on(
      table.courierId,
      table.status,
    ),
    index("delivery_tasks_merchant_status_idx").on(
      table.merchantId,
      table.status,
    ),
    index("delivery_tasks_order_idx").on(table.orderId),
  ],
);

export const deliveryEvents = pgTable(
  "delivery_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    taskId: uuid("task_id")
      .notNull()
      .references(() => deliveryTasks.id, { onDelete: "cascade" }),
    fromStatus: varchar("from_status", { length: 24 }),
    toStatus: varchar("to_status", { length: 24 }).notNull(),
    actorType: varchar("actor_type", { length: 20 }).notNull(),
    actorId: uuid("actor_id"),
    reasonCode: varchar("reason_code", { length: 40 }),
    reasonText: text("reason_text"),
    requestId: varchar("request_id", { length: 80 }),
    metadata: jsonb("metadata").$type<unknown>(),
    createdAt: createdAt(),
  },
  (table) => [
    check(
      "delivery_events_actor_check",
      inValues(table.actorType, DELIVERY_ACTOR_TYPES),
    ),
    index("delivery_events_task_idx").on(table.taskId, table.createdAt),
  ],
);

export const deliveryIssueReports = pgTable(
  "delivery_issue_reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    taskId: uuid("task_id")
      .notNull()
      .references(() => deliveryTasks.id, { onDelete: "cascade" }),
    reporterType: varchar("reporter_type", { length: 20 }).notNull(),
    reporterId: uuid("reporter_id"),
    type: varchar("type", { length: 40 }).notNull(),
    description: text("description").notNull().default(""),
    evidenceFileId: uuid("evidence_file_id").references(() => files.id, {
      onDelete: "set null",
    }),
    status: varchar("status", { length: 20 }).notNull().default("open"),
    resolutionAction: varchar("resolution_action", { length: 30 }),
    resolutionNote: text("resolution_note"),
    resolvedBy: uuid("resolved_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: createdAt(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  },
  (table) => [
    check(
      "delivery_issue_status_check",
      inValues(table.status, DELIVERY_ISSUE_STATUSES),
    ),
    check(
      "delivery_issue_resolution_check",
      sql`${table.resolutionAction} IS NULL OR ${table.resolutionAction} IN ('resume','reassign','merchant_self','cancel_refund','no_action')`,
    ),
    check(
      "delivery_issue_reporter_check",
      inValues(table.reporterType, DELIVERY_ACTOR_TYPES),
    ),
    index("delivery_issue_task_idx").on(table.taskId),
    index("delivery_issue_status_idx").on(table.status),
  ],
);

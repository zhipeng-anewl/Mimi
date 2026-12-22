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
  PAYMENT_EXCEPTION_STATUSES,
  PAYMENT_EXCEPTION_TYPES,
  PAYMENT_TRANSACTION_STATUSES,
  REFUND_TRANSACTION_STATUSES,
} from "./enums";
import { inValues } from "./sql-helpers";
import { orders } from "./orders";
import { users } from "./identity";

const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();

export const paymentTransactions = pgTable(
  "payment_transactions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "restrict" }),
    provider: varchar("provider", { length: 20 }).notNull().default("wechat_pay"),
    attemptNo: integer("attempt_no").notNull().default(1),
    spMchId: varchar("sp_mch_id", { length: 32 }).notNull(),
    subMchId: varchar("sub_mch_id", { length: 32 }).notNull(),
    appId: varchar("app_id", { length: 64 }).notNull(),
    outTradeNo: varchar("out_trade_no", { length: 32 }).notNull().unique(),
    providerTransactionId: varchar("provider_transaction_id", {
      length: 64,
    }).unique(),
    amountCents: bigint("amount_cents", { mode: "number" }).notNull(),
    currency: varchar("currency", { length: 3 }).notNull().default("CNY"),
    tradeType: varchar("trade_type", { length: 20 }).notNull().default("JSAPI"),
    payerOpenid: varchar("payer_openid", { length: 128 }).notNull(),
    status: varchar("status", { length: 24 }).notNull().default("created"),
    prepayId: varchar("prepay_id", { length: 128 }),
    prepayExpiresAt: timestamp("prepay_expires_at", { withTimezone: true }),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    callbackReceivedAt: timestamp("callback_received_at", {
      withTimezone: true,
    }),
    providerStatus: varchar("provider_status", { length: 40 }),
    lastQueriedAt: timestamp("last_queried_at", { withTimezone: true }),
    rawPayloadHash: text("raw_payload_hash"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    check(
      "payment_transactions_status_check",
      inValues(table.status, PAYMENT_TRANSACTION_STATUSES),
    ),
    check(
      "payment_transactions_amount_check",
      sql`${table.amountCents} > 0 AND ${table.attemptNo} > 0`,
    ),
    uniqueIndex("payment_transactions_order_attempt_unique").on(
      table.orderId,
      table.attemptNo,
    ),
    uniqueIndex("payment_transactions_single_active_unique")
      .on(table.orderId)
      .where(sql`${table.status} IN ('created', 'pending', 'paid')`),
    index("payment_transactions_order_status_idx").on(
      table.orderId,
      table.status,
    ),
    index("payment_transactions_status_created_idx").on(
      table.status,
      table.createdAt,
    ),
  ],
);

export const refundTransactions = pgTable(
  "refund_transactions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "restrict" }),
    paymentTransactionId: uuid("payment_transaction_id")
      .notNull()
      .references(() => paymentTransactions.id, { onDelete: "restrict" }),
    outRefundNo: varchar("out_refund_no", { length: 40 }).notNull().unique(),
    providerRefundId: varchar("provider_refund_id", { length: 64 }),
    amountCents: bigint("amount_cents", { mode: "number" }).notNull(),
    currency: varchar("currency", { length: 3 }).notNull().default("CNY"),
    reasonCode: varchar("reason_code", { length: 40 }).notNull(),
    reasonText: text("reason_text"),
    status: varchar("status", { length: 24 }).notNull().default("created"),
    providerStatus: varchar("provider_status", { length: 40 }),
    failureCode: varchar("failure_code", { length: 60 }),
    failureReason: text("failure_reason"),
    requestedByType: varchar("actor_type", { length: 20 }).notNull(),
    requestedById: uuid("requested_by_id"),
    callbackReceivedAt: timestamp("callback_received_at", {
      withTimezone: true,
    }),
    succeededAt: timestamp("succeeded_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    check(
      "refund_transactions_status_check",
      inValues(table.status, REFUND_TRANSACTION_STATUSES),
    ),
    check("refund_transactions_amount_check", sql`${table.amountCents} > 0`),
    index("refund_transactions_order_idx").on(table.orderId),
    index("refund_transactions_payment_status_idx").on(
      table.paymentTransactionId,
      table.status,
    ),
    index("refund_transactions_status_created_idx").on(
      table.status,
      table.createdAt,
    ),
  ],
);

export const paymentExceptions = pgTable(
  "payment_exceptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "restrict" }),
    paymentTransactionId: uuid("payment_transaction_id").references(
      () => paymentTransactions.id,
      { onDelete: "set null" },
    ),
    type: varchar("type", { length: 32 }).notNull(),
    status: varchar("status", { length: 20 }).notNull().default("open"),
    detail: jsonb("detail").notNull().$type<unknown>(),
    autoRefundId: uuid("auto_refund_id").references(
      () => refundTransactions.id,
      { onDelete: "set null" },
    ),
    resolvedBy: uuid("resolved_by").references(() => users.id, {
      onDelete: "set null",
    }),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    check(
      "payment_exceptions_type_check",
      inValues(table.type, PAYMENT_EXCEPTION_TYPES),
    ),
    check(
      "payment_exceptions_status_check",
      inValues(table.status, PAYMENT_EXCEPTION_STATUSES),
    ),
    index("payment_exceptions_order_idx").on(table.orderId),
    index("payment_exceptions_status_created_idx").on(
      table.status,
      table.createdAt,
    ),
  ],
);

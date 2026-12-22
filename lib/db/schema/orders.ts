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
  DELIVERY_METHODS,
  DELIVERY_PROVIDERS,
  INVENTORY_RESERVATION_STATUSES,
  ORDER_ACTOR_TYPES,
  ORDER_PAYMENT_STATUSES,
  ORDER_STATUSES,
} from "./enums";
import { inValues } from "./sql-helpers";
import { merchants, productSkus, products } from "./merchants";
import { users } from "./identity";

const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();

export const orders = pgTable(
  "orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderNo: varchar("order_no", { length: 32 }).notNull().unique(),
    clientRequestId: varchar("client_request_id", { length: 64 }),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    merchantId: uuid("merchant_id")
      .notNull()
      .references(() => merchants.id, { onDelete: "restrict" }),
    status: varchar("status", { length: 24 }).notNull().default("pending_payment"),
    paymentStatus: varchar("payment_status", { length: 24 })
      .notNull()
      .default("unpaid"),
    deliveryMethod: varchar("delivery_method", { length: 20 }).notNull(),
    deliveryProvider: varchar("delivery_provider", { length: 20 }).notNull(),
    subtotalCents: bigint("subtotal_cents", { mode: "number" }).notNull(),
    packFeeCents: bigint("pack_fee_cents", { mode: "number" })
      .notNull()
      .default(0),
    deliveryFeeCents: bigint("delivery_fee_cents", { mode: "number" })
      .notNull()
      .default(0),
    discountCents: bigint("discount_cents", { mode: "number" })
      .notNull()
      .default(0),
    totalCents: bigint("total_cents", { mode: "number" }).notNull(),
    refundedCents: bigint("refunded_cents", { mode: "number" })
      .notNull()
      .default(0),
    addressSnapshot: jsonb("address_snapshot").notNull().$type<unknown>(),
    merchantSnapshot: jsonb("merchant_snapshot").notNull().$type<unknown>(),
    contactSnapshotCiphertext: text("contact_snapshot_ciphertext").notNull(),
    contactSnapshotIv: text("contact_snapshot_iv").notNull(),
    contactSnapshotKeyVersion: integer("contact_snapshot_key_version")
      .notNull()
      .default(1),
    remark: varchar("remark", { length: 200 }).notNull().default(""),
    etaMinAt: timestamp("eta_min_at", { withTimezone: true }),
    etaMaxAt: timestamp("eta_max_at", { withTimezone: true }),
    paymentExpiresAt: timestamp("payment_expires_at", {
      withTimezone: true,
    }).notNull(),
    acceptExpiresAt: timestamp("accept_expires_at", { withTimezone: true }),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    readyAt: timestamp("ready_at", { withTimezone: true }),
    deliveringAt: timestamp("delivering_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    version: integer("version").notNull().default(1),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    check("orders_status_check", inValues(table.status, ORDER_STATUSES)),
    check(
      "orders_payment_status_check",
      inValues(table.paymentStatus, ORDER_PAYMENT_STATUSES),
    ),
    check(
      "orders_delivery_method_check",
      inValues(table.deliveryMethod, DELIVERY_METHODS),
    ),
    check(
      "orders_delivery_provider_check",
      inValues(table.deliveryProvider, DELIVERY_PROVIDERS),
    ),
    check(
      "orders_amount_check",
      sql`${table.subtotalCents} >= 0 AND ${table.packFeeCents} >= 0 AND ${table.deliveryFeeCents} >= 0 AND ${table.discountCents} >= 0 AND ${table.totalCents} = ${table.subtotalCents} + ${table.packFeeCents} + ${table.deliveryFeeCents} - ${table.discountCents} AND ${table.refundedCents} >= 0`,
    ),
    uniqueIndex("orders_customer_request_unique")
      .on(table.customerId, table.clientRequestId)
      .where(sql`${table.clientRequestId} IS NOT NULL`),
    index("orders_customer_created_idx").on(table.customerId, table.createdAt),
    index("orders_merchant_status_created_idx").on(
      table.merchantId,
      table.status,
      table.createdAt,
    ),
    index("orders_status_created_idx").on(table.status, table.createdAt),
  ],
);

export const orderItems = pgTable(
  "order_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    productId: uuid("product_id").references(() => products.id, {
      onDelete: "set null",
    }),
    skuId: uuid("sku_id").references(() => productSkus.id, {
      onDelete: "set null",
    }),
    productNameSnapshot: varchar("product_name_snapshot", {
      length: 120,
    }).notNull(),
    skuNameSnapshot: varchar("sku_name_snapshot", { length: 80 }).notNull(),
    unitPriceCents: bigint("unit_price_cents", { mode: "number" }).notNull(),
    quantity: integer("quantity").notNull(),
    lineTotalCents: bigint("line_total_cents", { mode: "number" }).notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    check("order_items_quantity_check", sql`${table.quantity} > 0`),
    check(
      "order_items_amount_check",
      sql`${table.unitPriceCents} >= 0 AND ${table.lineTotalCents} >= 0`,
    ),
    index("order_items_order_idx").on(table.orderId),
  ],
);

export const inventoryReservations = pgTable(
  "inventory_reservations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    skuId: uuid("sku_id")
      .notNull()
      .references(() => productSkus.id, { onDelete: "restrict" }),
    quantity: integer("quantity").notNull(),
    status: varchar("status", { length: 20 })
      .notNull()
      .default("reserved"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    check(
      "inventory_reservations_status_check",
      inValues(table.status, INVENTORY_RESERVATION_STATUSES),
    ),
    check("inventory_reservations_quantity_check", sql`${table.quantity} > 0`),
    uniqueIndex("inventory_reservations_order_sku_unique").on(
      table.orderId,
      table.skuId,
    ),
    index("inventory_reservations_status_expiry_idx").on(
      table.status,
      table.expiresAt,
    ),
    index("inventory_reservations_sku_idx").on(table.skuId),
  ],
);

export const orderStatusEvents = pgTable(
  "order_status_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    fromStatus: varchar("from_status", { length: 24 }),
    toStatus: varchar("to_status", { length: 24 }).notNull(),
    actorType: varchar("actor_type", { length: 20 }).notNull(),
    actorId: uuid("actor_id"),
    reasonCode: varchar("reason_code", { length: 40 }),
    reasonText: text("reason_text"),
    metadata: jsonb("metadata").$type<unknown>(),
    createdAt: createdAt(),
  },
  (table) => [
    check(
      "order_status_events_from_check",
      sql`${table.fromStatus} IS NULL OR ${table.fromStatus} IN ('pending_payment','pending_acceptance','preparing','ready','delivering','completed','cancelled')`,
    ),
    check(
      "order_status_events_to_check",
      sql`${table.toStatus} IN ('pending_payment','pending_acceptance','preparing','ready','delivering','completed','cancelled')`,
    ),
    check(
      "order_status_events_actor_check",
      inValues(table.actorType, ORDER_ACTOR_TYPES),
    ),
    index("order_status_events_order_idx").on(table.orderId, table.createdAt),
  ],
);

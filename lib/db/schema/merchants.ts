import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  char,
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import {
  MERCHANT_STAFF_ROLES,
  MERCHANT_STAFF_STATUSES,
  MERCHANT_STATUSES,
  MERCHANT_SUB_MCH_STATUSES,
  PRODUCT_SKU_STATUSES,
  PRODUCT_STATUSES,
} from "./enums";
import { inValues } from "./sql-helpers";
import { dormZones, pickupPoints } from "./areas";
import { users } from "./identity";
import { files } from "./platform";

const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();

export const merchants = pgTable(
  "merchants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    zoneId: uuid("zone_id")
      .notNull()
      .references(() => dormZones.id, { onDelete: "restrict" }),
    name: varchar("name", { length: 120 }).notNull(),
    description: text("description").notNull().default(""),
    logoFileId: uuid("logo_file_id").references(() => files.id, {
      onDelete: "set null",
    }),
    pickupPointId: uuid("pickup_point_id").references(() => pickupPoints.id, {
      onDelete: "set null",
    }),
    status: varchar("status", { length: 20 }).notNull().default("pending"),
    acceptingOrders: boolean("accepting_orders").notNull().default(false),
    prepMinutes: integer("prep_minutes").notNull().default(15),
    minOrderCents: bigint("min_order_cents", { mode: "number" })
      .notNull()
      .default(0),
    packFeeCents: bigint("pack_fee_cents", { mode: "number" })
      .notNull()
      .default(0),
    supportsSelfDelivery: boolean("supports_self_delivery")
      .notNull()
      .default(false),
    supportsPlatformDelivery: boolean("supports_platform_delivery")
      .notNull()
      .default(true),
    commissionRateBps: integer("commission_rate_bps"),
    wechatSubMchId: varchar("wechat_sub_mch_id", { length: 32 }),
    wechatSubMchStatus: varchar("wechat_sub_mch_status", { length: 20 })
      .notNull()
      .default("pending"),
    contactPhoneCiphertext: text("contact_phone_ciphertext").notNull(),
    contactPhoneIv: text("contact_phone_iv").notNull(),
    piiKeyVersion: integer("pii_key_version").notNull().default(1),
    contactPhoneLast4: char("contact_phone_last4", { length: 4 }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    check(
      "merchants_status_check",
      inValues(table.status, MERCHANT_STATUSES),
    ),
    check("merchants_prep_minutes_check", sql`${table.prepMinutes} >= 0`),
    check(
      "merchants_min_order_check",
      sql`${table.minOrderCents} >= 0 AND ${table.packFeeCents} >= 0`,
    ),
    check(
      "merchants_commission_check",
      sql`${table.commissionRateBps} IS NULL OR (${table.commissionRateBps} >= 0 AND ${table.commissionRateBps} <= 10000)`,
    ),
    check(
      "merchants_sub_mch_status_check",
      inValues(table.wechatSubMchStatus, MERCHANT_SUB_MCH_STATUSES),
    ),
    uniqueIndex("merchants_zone_name_unique").on(table.zoneId, table.name),
    index("merchants_zone_status_idx").on(table.zoneId, table.status),
  ],
);

export const merchantStaff = pgTable(
  "merchant_staff",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    merchantId: uuid("merchant_id")
      .notNull()
      .references(() => merchants.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: varchar("role", { length: 20 }).notNull(),
    status: varchar("status", { length: 20 }).notNull().default("active"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("merchant_staff_merchant_user_unique").on(
      table.merchantId,
      table.userId,
    ),
    check(
      "merchant_staff_role_check",
      inValues(table.role, MERCHANT_STAFF_ROLES),
    ),
    check(
      "merchant_staff_status_check",
      inValues(table.status, MERCHANT_STAFF_STATUSES),
    ),
    index("merchant_staff_user_status_idx").on(table.userId, table.status),
  ],
);

export const products = pgTable(
  "products",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    merchantId: uuid("merchant_id")
      .notNull()
      .references(() => merchants.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 120 }).notNull(),
    description: text("description").notNull().default(""),
    imageFileId: uuid("image_file_id").references(() => files.id, {
      onDelete: "set null",
    }),
    status: varchar("status", { length: 20 }).notNull().default("draft"),
    displayOrder: integer("display_order").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    check("products_status_check", inValues(table.status, PRODUCT_STATUSES)),
    uniqueIndex("products_merchant_name_unique").on(
      table.merchantId,
      table.name,
    ),
    index("products_merchant_status_order_idx").on(
      table.merchantId,
      table.status,
      table.displayOrder,
    ),
  ],
);

export const productSkus = pgTable(
  "product_skus",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 80 }).notNull().default("默认"),
    priceCents: bigint("price_cents", { mode: "number" }).notNull(),
    stockQuantity: integer("stock_quantity").notNull().default(0),
    reservedQuantity: integer("reserved_quantity").notNull().default(0),
    unlimitedStock: boolean("unlimited_stock").notNull().default(false),
    status: varchar("status", { length: 20 }).notNull().default("active"),
    version: integer("version").notNull().default(1),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    check(
      "product_skus_status_check",
      inValues(table.status, PRODUCT_SKU_STATUSES),
    ),
    check(
      "product_skus_price_check",
      sql`${table.priceCents} >= 0`,
    ),
    check(
      "product_skus_stock_check",
      sql`${table.stockQuantity} >= 0 AND ${table.reservedQuantity} >= 0 AND ${table.stockQuantity} >= ${table.reservedQuantity}`,
    ),
    uniqueIndex("product_skus_product_name_unique").on(
      table.productId,
      table.name,
    ),
    index("product_skus_product_status_idx").on(
      table.productId,
      table.status,
    ),
  ],
);

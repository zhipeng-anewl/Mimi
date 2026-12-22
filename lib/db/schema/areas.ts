import { sql } from "drizzle-orm";
import {
  boolean,
  char,
  check,
  index,
  integer,
  numeric,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import {
  CAMPUS_STATUSES,
  DORM_BUILDING_STATUSES,
  DORM_ZONE_STATUSES,
  PICKUP_POINT_STATUSES,
  USER_ADDRESS_STATUSES,
} from "./enums";
import { inValues } from "./sql-helpers";
import { users } from "./identity";

const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();

export const campuses = pgTable(
  "campuses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: varchar("name", { length: 120 }).notNull(),
    status: varchar("status", { length: 20 }).notNull().default("active"),
    timezone: varchar("timezone", { length: 64 }).notNull().default("Asia/Shanghai"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    check("campuses_status_check", inValues(table.status, CAMPUS_STATUSES)),
    uniqueIndex("campuses_single_active_unique")
      .on(table.status)
      .where(sql`${table.status} = 'active'`),
  ],
);

export const dormZones = pgTable(
  "dorm_zones",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    campusId: uuid("campus_id")
      .notNull()
      .references(() => campuses.id, { onDelete: "restrict" }),
    name: varchar("name", { length: 120 }).notNull(),
    status: varchar("status", { length: 20 }).notNull().default("active"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    check("dorm_zones_status_check", inValues(table.status, DORM_ZONE_STATUSES)),
    uniqueIndex("dorm_zones_single_active_unique")
      .on(table.status)
      .where(sql`${table.status} = 'active'`),
    index("dorm_zones_campus_idx").on(table.campusId),
  ],
);

export const pickupPoints = pgTable(
  "pickup_points",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    zoneId: uuid("zone_id")
      .notNull()
      .references(() => dormZones.id, { onDelete: "restrict" }),
    name: varchar("name", { length: 120 }).notNull(),
    latitude: numeric("latitude", { precision: 9, scale: 6 }),
    longitude: numeric("longitude", { precision: 9, scale: 6 }),
    status: varchar("status", { length: 20 }).notNull().default("active"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    check(
      "pickup_points_status_check",
      inValues(table.status, PICKUP_POINT_STATUSES),
    ),
    index("pickup_points_zone_status_idx").on(table.zoneId, table.status),
  ],
);

export const dormBuildings = pgTable(
  "dorm_buildings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    zoneId: uuid("zone_id")
      .notNull()
      .references(() => dormZones.id, { onDelete: "restrict" }),
    name: varchar("name", { length: 80 }).notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    floorCount: smallint("floor_count").notNull(),
    latitude: numeric("latitude", { precision: 9, scale: 6 }),
    longitude: numeric("longitude", { precision: 9, scale: 6 }),
    downstairsEnabled: boolean("downstairs_enabled").notNull().default(true),
    doorEnabled: boolean("door_enabled").notNull().default(false),
    pickupPointId: uuid("pickup_point_id").references(() => pickupPoints.id, {
      onDelete: "set null",
    }),
    status: varchar("status", { length: 20 }).notNull().default("active"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    check(
      "dorm_buildings_status_check",
      inValues(table.status, DORM_BUILDING_STATUSES),
    ),
    check("dorm_buildings_floor_count_check", sql`${table.floorCount} > 0`),
    uniqueIndex("dorm_buildings_zone_name_unique").on(
      table.zoneId,
      table.name,
    ),
    index("dorm_buildings_zone_status_idx").on(table.zoneId, table.status),
  ],
);

export const userAddresses = pgTable(
  "user_addresses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    buildingId: uuid("building_id")
      .notNull()
      .references(() => dormBuildings.id, { onDelete: "restrict" }),
    floor: smallint("floor").notNull(),
    room: varchar("room", { length: 30 }).notNull(),
    contactName: varchar("contact_name", { length: 80 }).notNull(),
    phoneCiphertext: text("phone_ciphertext").notNull(),
    phoneIv: text("phone_iv").notNull(),
    piiKeyVersion: smallint("pii_key_version").notNull().default(1),
    phoneLast4: char("phone_last4", { length: 4 }).notNull(),
    isDefault: boolean("is_default").notNull().default(false),
    status: varchar("status", { length: 20 }).notNull().default("active"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    check(
      "user_addresses_status_check",
      inValues(table.status, USER_ADDRESS_STATUSES),
    ),
    check("user_addresses_floor_check", sql`${table.floor} > 0`),
    index("user_addresses_user_status_idx").on(table.userId, table.status),
    uniqueIndex("user_addresses_single_default_unique")
      .on(table.userId)
      .where(sql`${table.isDefault} = true AND ${table.status} = 'active'`),
  ],
);

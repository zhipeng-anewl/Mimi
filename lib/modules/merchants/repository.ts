import { and, count, eq, inArray } from "drizzle-orm";

import { getDb } from "@/lib/db/client";
import {
  writeAuditLogWithTx,
  type AuditLogInput,
} from "@/lib/modules/audit/audit-log";
import { DomainError } from "@/lib/shared/errors";
import {
  dormZones,
  merchantStaff,
  merchants,
  products,
  userRoles,
  users,
  type MerchantStaffRole,
  type MerchantStaffStatus,
  type MerchantStatus,
  type MerchantSubMchStatus,
} from "@/lib/db/schema";

import type {
  MerchantAdminView,
  MerchantContext,
  MerchantRecord,
  MerchantRepository,
  MerchantStaffRecord,
  MerchantView,
} from "./types";
import { toMerchantView } from "./view";

type MerchantRow = typeof merchants.$inferSelect;
type StaffRow = typeof merchantStaff.$inferSelect;

function mapMerchant(row: MerchantRow): MerchantRecord {
  return {
    id: row.id,
    zoneId: row.zoneId,
    name: row.name,
    description: row.description,
    logoFileId: row.logoFileId,
    pickupPointId: row.pickupPointId,
    status: row.status as MerchantStatus,
    acceptingOrders: row.acceptingOrders,
    prepMinutes: row.prepMinutes,
    minOrderCents: row.minOrderCents,
    packFeeCents: row.packFeeCents,
    supportsSelfDelivery: row.supportsSelfDelivery,
    supportsPlatformDelivery: row.supportsPlatformDelivery,
    commissionRateBps: row.commissionRateBps,
    wechatSubMchId: row.wechatSubMchId,
    wechatSubMchStatus: row.wechatSubMchStatus as MerchantSubMchStatus,
    contactPhoneCiphertext: row.contactPhoneCiphertext,
    contactPhoneIv: row.contactPhoneIv,
    piiKeyVersion: row.piiKeyVersion,
    contactPhoneLast4: row.contactPhoneLast4,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function mapStaff(row: StaffRow): MerchantStaffRecord {
  return {
    id: row.id,
    merchantId: row.merchantId,
    userId: row.userId,
    role: row.role as MerchantStaffRole,
    status: row.status as MerchantStaffStatus,
  };
}

export function createDrizzleMerchantRepository(): MerchantRepository {
  return {
    async findActiveZoneId() {
      const rows = await getDb()
        .select({ id: dormZones.id })
        .from(dormZones)
        .where(eq(dormZones.status, "active"))
        .limit(1);

      return rows[0]?.id ?? null;
    },

    async findUser(userId) {
      const rows = await getDb()
        .select({
          id: users.id,
          displayName: users.displayName,
          status: users.status,
        })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);

      const row = rows[0];

      return row === undefined
        ? null
        : {
            id: row.id,
            displayName: row.displayName,
            status: row.status as "active" | "disabled",
          };
    },

    async findStaffByUserId(userId) {
      const rows = await getDb()
        .select({
          merchant: merchants,
          staff: merchantStaff,
        })
        .from(merchantStaff)
        .innerJoin(merchants, eq(merchantStaff.merchantId, merchants.id))
        .where(eq(merchantStaff.userId, userId))
        .limit(1);

      const row = rows[0];

      if (row === undefined) {
        return null;
      }

      const context: MerchantContext = {
        merchant: mapMerchant(row.merchant),
        staff: mapStaff(row.staff),
      };

      return context;
    },

    async findStaff(userId, merchantId) {
      const rows = await getDb()
        .select()
        .from(merchantStaff)
        .where(
          and(
            eq(merchantStaff.userId, userId),
            eq(merchantStaff.merchantId, merchantId),
          ),
        )
        .limit(1);

      const row = rows[0];
      return row === undefined ? null : mapStaff(row);
    },

    async findMerchantById(merchantId) {
      const rows = await getDb()
        .select()
        .from(merchants)
        .where(eq(merchants.id, merchantId))
        .limit(1);

      const row = rows[0];
      return row === undefined ? null : mapMerchant(row);
    },

    async listMerchants() {
      const rows = await getDb()
        .select({
          merchant: merchants,
          ownerUserId: merchantStaff.userId,
          ownerDisplayName: users.displayName,
        })
        .from(merchants)
        .leftJoin(
          merchantStaff,
          and(
            eq(merchantStaff.merchantId, merchants.id),
            eq(merchantStaff.role, "owner"),
          ),
        )
        .leftJoin(users, eq(users.id, merchantStaff.userId))
        .orderBy(merchants.createdAt);

      return rows.map((row) => {
        const view: MerchantAdminView = {
          ...toMerchantView(mapMerchant(row.merchant)),
          ownerUserId: row.ownerUserId ?? null,
          ownerDisplayName: row.ownerDisplayName ?? null,
        };
        return view;
      });
    },

    async listActiveMerchants() {
      const rows = await getDb()
        .select()
        .from(merchants)
        .where(eq(merchants.status, "active"))
        .orderBy(merchants.name);

      return rows.map((row) => toMerchantView(mapMerchant(row)));
    },

    async applyMerchant(input) {
      const db = getDb();
      let merchant: MerchantRecord | undefined;

      await db.transaction(async (tx) => {
        const inserted = await tx
          .insert(merchants)
          .values({
            zoneId: input.zoneId,
            name: input.name,
            description: input.description,
            pickupPointId: input.pickupPointId,
            status: "pending",
            acceptingOrders: false,
            contactPhoneCiphertext: input.phone.ciphertext,
            contactPhoneIv: input.phone.iv,
            piiKeyVersion: input.phone.keyVersion,
            contactPhoneLast4: input.phone.last4,
          })
          .returning();

        const merchantRow = inserted[0];

        if (merchantRow === undefined) {
          throw new Error("商家创建失败");
        }

        await tx.insert(merchantStaff).values({
          merchantId: merchantRow.id,
          userId: input.userId,
          role: "owner",
          status: "active",
        });

        const roleRows = await tx
          .insert(userRoles)
          .values({
            userId: input.userId,
            role: "merchant",
            status: "pending",
          })
          .onConflictDoNothing({
            target: [userRoles.userId, userRoles.role],
          })
          .returning({ id: userRoles.id });

        // 并发重复申请：唯一约束吸收冲突后回滚整个申请，避免重复建店。
        if (roleRows.length === 0) {
          throw new DomainError(
            "MERCHANT_APPLICATION_EXISTS",
            "该账号已经提交过商家申请",
            409,
          );
        }

        merchant = mapMerchant(merchantRow);
      });

      if (merchant === undefined) {
        throw new Error("商家创建失败");
      }

      return merchant;
    },

    async approveMerchant(merchantId, audit?: AuditLogInput) {
      const db = getDb();
      const now = new Date();

      await db.transaction(async (tx) => {
        await tx
          .update(merchants)
          .set({ status: "active", updatedAt: now })
          .where(eq(merchants.id, merchantId));

        const staffRows = await tx
          .update(merchantStaff)
          .set({ status: "active", updatedAt: now })
          .where(eq(merchantStaff.merchantId, merchantId))
          .returning({ userId: merchantStaff.userId });

        const userIds = staffRows.map((row) => row.userId);

        if (userIds.length > 0) {
          await tx
            .update(userRoles)
            .set({ status: "active", approvedAt: now })
            .where(
              and(
                eq(userRoles.role, "merchant"),
                inArray(userRoles.userId, userIds),
              ),
            );
        }

        if (audit !== undefined) {
          await writeAuditLogWithTx(tx, audit);
        }
      });
    },

    async setMerchantStatus(merchantId, status, audit?: AuditLogInput) {
      const db = getDb();
      const now = new Date();

      await db.transaction(async (tx) => {
        await tx
          .update(merchants)
          .set({
            status,
            acceptingOrders: false,
            updatedAt: now,
          })
          .where(eq(merchants.id, merchantId));

        const staffRows = await tx
          .update(merchantStaff)
          .set({ status: "suspended", updatedAt: now })
          .where(eq(merchantStaff.merchantId, merchantId))
          .returning({ userId: merchantStaff.userId });

        const userIds = staffRows.map((row) => row.userId);

        if (userIds.length > 0) {
          await tx
            .update(userRoles)
            .set({ status: "suspended" })
            .where(
              and(
                eq(userRoles.role, "merchant"),
                inArray(userRoles.userId, userIds),
              ),
            );
        }

        if (audit !== undefined) {
          await writeAuditLogWithTx(tx, audit);
        }
      });
    },

    async updateMerchantProfile(merchantId, input) {
      const setValues: {
        name?: string;
        description?: string;
        logoFileId?: string | null;
        pickupPointId?: string | null;
        acceptingOrders?: boolean;
        prepMinutes?: number;
        minOrderCents?: number;
        packFeeCents?: number;
        supportsSelfDelivery?: boolean;
        supportsPlatformDelivery?: boolean;
        contactPhoneCiphertext?: string;
        contactPhoneIv?: string;
        piiKeyVersion?: number;
        contactPhoneLast4?: string;
        updatedAt: Date;
      } = { updatedAt: new Date() };

      if (input.name !== undefined) setValues.name = input.name;
      if (input.description !== undefined) setValues.description = input.description;
      if (input.logoFileId !== undefined) setValues.logoFileId = input.logoFileId;
      if (input.pickupPointId !== undefined) {
        setValues.pickupPointId = input.pickupPointId;
      }
      if (input.acceptingOrders !== undefined) {
        setValues.acceptingOrders = input.acceptingOrders;
      }
      if (input.prepMinutes !== undefined) setValues.prepMinutes = input.prepMinutes;
      if (input.minOrderCents !== undefined) {
        setValues.minOrderCents = input.minOrderCents;
      }
      if (input.packFeeCents !== undefined) {
        setValues.packFeeCents = input.packFeeCents;
      }
      if (input.supportsSelfDelivery !== undefined) {
        setValues.supportsSelfDelivery = input.supportsSelfDelivery;
      }
      if (input.supportsPlatformDelivery !== undefined) {
        setValues.supportsPlatformDelivery = input.supportsPlatformDelivery;
      }
      if (input.phone !== undefined) {
        setValues.contactPhoneCiphertext = input.phone.ciphertext;
        setValues.contactPhoneIv = input.phone.iv;
        setValues.piiKeyVersion = input.phone.keyVersion;
        setValues.contactPhoneLast4 = input.phone.last4;
      }

      const rows = await getDb()
        .update(merchants)
        .set(setValues)
        .where(eq(merchants.id, merchantId))
        .returning();

      const row = rows[0];

      if (row === undefined) {
        throw new Error("商家更新失败");
      }

      return mapMerchant(row);
    },

    async countProducts(merchantId) {
      const rows = await getDb()
        .select({ value: count() })
        .from(products)
        .where(eq(products.merchantId, merchantId));

      return Number(rows[0]?.value ?? 0);
    },
  };
}

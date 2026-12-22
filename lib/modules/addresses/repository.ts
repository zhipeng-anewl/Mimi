import { and, desc, eq } from "drizzle-orm";

import { getDb } from "@/lib/db/client";
import {
  dormBuildings,
  userAddresses,
  type UserAddressStatus,
} from "@/lib/db/schema";
import { DomainError } from "@/lib/shared/errors";

import type {
  AddressRecord,
  AddressRepository,
  BuildingRecord,
} from "./types";

type BuildingRow = typeof dormBuildings.$inferSelect;

function mapBuilding(row: BuildingRow): BuildingRecord {
  return {
    id: row.id,
    name: row.name,
    sortOrder: row.sortOrder,
    floorCount: row.floorCount,
    status: row.status as "active" | "disabled",
    downstairsEnabled: row.downstairsEnabled,
    doorEnabled: row.doorEnabled,
  };
}

function mapAddress(
  row: typeof userAddresses.$inferSelect,
  buildingName: string,
): AddressRecord {
  return {
    id: row.id,
    userId: row.userId,
    buildingId: row.buildingId,
    buildingName,
    floor: row.floor,
    room: row.room,
    contactName: row.contactName,
    phoneCiphertext: row.phoneCiphertext,
    phoneIv: row.phoneIv,
    piiKeyVersion: row.piiKeyVersion,
    phoneLast4: row.phoneLast4,
    isDefault: row.isDefault,
    status: row.status as UserAddressStatus,
  };
}

export function createDrizzleAddressRepository(): AddressRepository {
  const repository: AddressRepository = {
    async findBuilding(buildingId) {
      const rows = await getDb()
        .select()
        .from(dormBuildings)
        .where(eq(dormBuildings.id, buildingId))
        .limit(1);

      const row = rows[0];
      return row === undefined ? null : mapBuilding(row);
    },

    async listBuildings() {
      const rows = await getDb()
        .select()
        .from(dormBuildings)
        .where(eq(dormBuildings.status, "active"))
        .orderBy(dormBuildings.sortOrder, dormBuildings.name);

      return rows.map(mapBuilding);
    },

    async listAddresses(userId) {
      const rows = await getDb()
        .select({
          address: userAddresses,
          buildingName: dormBuildings.name,
        })
        .from(userAddresses)
        .innerJoin(
          dormBuildings,
          eq(userAddresses.buildingId, dormBuildings.id),
        )
        .where(
          and(
            eq(userAddresses.userId, userId),
            eq(userAddresses.status, "active"),
          ),
        )
        .orderBy(desc(userAddresses.isDefault), desc(userAddresses.createdAt));

      return rows.map((row) => mapAddress(row.address, row.buildingName));
    },

    async findAddress(userId, addressId) {
      const rows = await getDb()
        .select({
          address: userAddresses,
          buildingName: dormBuildings.name,
        })
        .from(userAddresses)
        .innerJoin(
          dormBuildings,
          eq(userAddresses.buildingId, dormBuildings.id),
        )
        .where(
          and(
            eq(userAddresses.userId, userId),
            eq(userAddresses.id, addressId),
          ),
        )
        .limit(1);

      const row = rows[0];
      return row === undefined
        ? null
        : mapAddress(row.address, row.buildingName);
    },

    async createAddress(input) {
      const db = getDb();
      let addressId: string | undefined;

      await db.transaction(async (tx) => {
        if (input.isDefault) {
          await tx
            .update(userAddresses)
            .set({ isDefault: false })
            .where(
              and(
                eq(userAddresses.userId, input.userId),
                eq(userAddresses.status, "active"),
              ),
            );
        }

        const inserted = await tx
          .insert(userAddresses)
          .values({
            userId: input.userId,
            buildingId: input.buildingId,
            floor: input.floor,
            room: input.room,
            contactName: input.contactName,
            phoneCiphertext: input.phone.ciphertext,
            phoneIv: input.phone.iv,
            piiKeyVersion: input.phone.keyVersion,
            phoneLast4: input.phone.last4,
            isDefault: input.isDefault,
          })
          .returning({ id: userAddresses.id });

        addressId = inserted[0]?.id;

        if (addressId === undefined) {
          throw new Error("地址创建失败");
        }
      });

      if (addressId === undefined) {
        throw new Error("地址创建失败");
      }

      const record = await repository.findAddress(input.userId, addressId);

      if (record === null) {
        throw new Error("地址创建后读取失败");
      }

      return record;
    },

    async updateAddress(input) {
      const db = getDb();

      await db.transaction(async (tx) => {
        if (input.isDefault === true) {
          await tx
            .update(userAddresses)
            .set({ isDefault: false })
            .where(
              and(
                eq(userAddresses.userId, input.userId),
                eq(userAddresses.status, "active"),
              ),
            );
        }

        const setValues: {
          buildingId: string;
          floor: number;
          room: string;
          contactName: string;
          isDefault?: boolean;
          phoneCiphertext?: string;
          phoneIv?: string;
          piiKeyVersion?: number;
          phoneLast4?: string;
        } = {
          buildingId: input.buildingId,
          floor: input.floor,
          room: input.room,
          contactName: input.contactName,
        };

        if (input.isDefault !== null) {
          setValues.isDefault = input.isDefault;
        }

        if (input.phone !== null) {
          setValues.phoneCiphertext = input.phone.ciphertext;
          setValues.phoneIv = input.phone.iv;
          setValues.piiKeyVersion = input.phone.keyVersion;
          setValues.phoneLast4 = input.phone.last4;
        }

        const result = await tx
          .update(userAddresses)
          .set(setValues)
          .where(
            and(
              eq(userAddresses.userId, input.userId),
              eq(userAddresses.id, input.addressId),
              eq(userAddresses.status, "active"),
            ),
          )
          .returning({ id: userAddresses.id });

        if (result.length === 0) {
          throw new DomainError("ADDRESS_NOT_FOUND", "地址不存在", 404);
        }
      });

      return repository.findAddress(input.userId, input.addressId);
    },

    async disableAddress(userId, addressId) {
      const result = await getDb()
        .update(userAddresses)
        .set({ status: "disabled", isDefault: false })
        .where(
          and(
            eq(userAddresses.userId, userId),
            eq(userAddresses.id, addressId),
            eq(userAddresses.status, "active"),
          ),
        )
        .returning({ id: userAddresses.id });

      return result.length > 0;
    },

    async setDefaultAddress(userId, addressId) {
      const db = getDb();

      await db.transaction(async (tx) => {
        await tx
          .update(userAddresses)
          .set({ isDefault: false })
          .where(
            and(
              eq(userAddresses.userId, userId),
              eq(userAddresses.status, "active"),
            ),
          );

        const result = await tx
          .update(userAddresses)
          .set({ isDefault: true })
          .where(
            and(
              eq(userAddresses.userId, userId),
              eq(userAddresses.id, addressId),
              eq(userAddresses.status, "active"),
            ),
          )
          .returning({ id: userAddresses.id });

        if (result.length === 0) {
          throw new DomainError("ADDRESS_NOT_FOUND", "地址不存在", 404);
        }
      });

      return repository.findAddress(userId, addressId);
    },
  };

  return repository;
}

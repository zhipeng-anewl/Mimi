import { randomUUID } from "node:crypto";

import { describe, expect, it } from "vitest";

import type {
  AddressRecord,
  AddressRepository,
  AddressUpdateInput,
  BuildingRecord,
  EncryptedPhone,
} from "@/lib/modules/addresses/types";
import {
  createAddress,
  disableAddress,
  listAddresses,
  setDefaultAddress,
  updateAddress,
} from "@/lib/modules/addresses/service";
import { createSecretBoxKeyring } from "@/lib/modules/privacy/secret-box";
import { DomainError } from "@/lib/shared/errors";

const KEY = Buffer.alloc(32, 5).toString("base64");

class MemoryAddressRepository implements AddressRepository {
  readonly buildings: BuildingRecord[] = [
    {
      id: "building-1",
      name: "1栋",
      sortOrder: 1,
      floorCount: 6,
      status: "active",
      downstairsEnabled: true,
      doorEnabled: false,
    },
    {
      id: "building-4",
      name: "4栋",
      sortOrder: 4,
      floorCount: 7,
      status: "active",
      downstairsEnabled: true,
      doorEnabled: false,
    },
  ];
  readonly addresses = new Map<string, AddressRecord>();

  async findBuilding(buildingId: string): Promise<BuildingRecord | null> {
    return this.buildings.find((building) => building.id === buildingId) ?? null;
  }

  async listBuildings(): Promise<BuildingRecord[]> {
    return this.buildings;
  }

  async listAddresses(userId: string): Promise<AddressRecord[]> {
    return [...this.addresses.values()]
      .filter(
        (address) => address.userId === userId && address.status === "active",
      )
      .sort((left, right) => Number(right.isDefault) - Number(left.isDefault));
  }

  async findAddress(userId: string, addressId: string): Promise<AddressRecord | null> {
    const address = this.addresses.get(addressId);
    return address !== undefined && address.userId === userId ? address : null;
  }

  async createAddress(input: {
    userId: string;
    buildingId: string;
    floor: number;
    room: string;
    contactName: string;
    phone: EncryptedPhone;
    isDefault: boolean;
  }): Promise<AddressRecord> {
    const building = this.buildings.find(
      (candidate) => candidate.id === input.buildingId,
    );

    if (building === undefined) {
      throw new Error("building missing");
    }

    if (input.isDefault) {
      for (const address of this.addresses.values()) {
        if (address.userId === input.userId) {
          this.addresses.set(address.id, { ...address, isDefault: false });
        }
      }
    }

    const record: AddressRecord = {
      id: randomUUID(),
      userId: input.userId,
      buildingId: input.buildingId,
      buildingName: building.name,
      floor: input.floor,
      room: input.room,
      contactName: input.contactName,
      phoneCiphertext: input.phone.ciphertext,
      phoneIv: input.phone.iv,
      piiKeyVersion: input.phone.keyVersion,
      phoneLast4: input.phone.last4,
      isDefault: input.isDefault,
      status: "active",
    };
    this.addresses.set(record.id, record);
    return record;
  }

  async updateAddress(input: {
    userId: string;
    addressId: string;
    buildingId: string;
    floor: number;
    room: string;
    contactName: string;
    phone: EncryptedPhone | null;
    isDefault: boolean | null;
  }): Promise<AddressRecord | null> {
    const existing = await this.findAddress(input.userId, input.addressId);

    if (existing === null) {
      return null;
    }

    const building = this.buildings.find(
      (candidate) => candidate.id === input.buildingId,
    );

    if (building === undefined) {
      return null;
    }

    if (input.isDefault === true) {
      for (const address of this.addresses.values()) {
        if (address.userId === input.userId) {
          this.addresses.set(address.id, { ...address, isDefault: false });
        }
      }
    }

    const record: AddressRecord = {
      ...existing,
      buildingId: input.buildingId,
      buildingName: building.name,
      floor: input.floor,
      room: input.room,
      contactName: input.contactName,
      ...(input.phone === null
        ? {}
        : {
            phoneCiphertext: input.phone.ciphertext,
            phoneIv: input.phone.iv,
            piiKeyVersion: input.phone.keyVersion,
            phoneLast4: input.phone.last4,
          }),
      isDefault: input.isDefault ?? existing.isDefault,
    };
    this.addresses.set(record.id, record);
    return record;
  }

  async disableAddress(userId: string, addressId: string): Promise<boolean> {
    const existing = await this.findAddress(userId, addressId);

    if (existing === null) {
      return false;
    }

    this.addresses.set(addressId, {
      ...existing,
      status: "disabled",
      isDefault: false,
    });
    return true;
  }

  async setDefaultAddress(
    userId: string,
    addressId: string,
  ): Promise<AddressRecord | null> {
    const existing = await this.findAddress(userId, addressId);

    if (existing === null) {
      return null;
    }

    for (const address of this.addresses.values()) {
      if (address.userId === userId) {
        this.addresses.set(address.id, { ...address, isDefault: false });
      }
    }

    const record = { ...existing, isDefault: true };
    this.addresses.set(addressId, record);
    return record;
  }
}

function createFixture() {
  const repository = new MemoryAddressRepository();
  const deps = {
    repository,
    piiKeyring: createSecretBoxKeyring({ 1: KEY }, 1),
  };

  return { repository, deps };
}

describe("address service", () => {
  it("creates an address with encrypted phone and masked view", async () => {
    const { repository, deps } = createFixture();
    const address = await createAddress(
      "user-1",
      {
        buildingId: "building-1",
        floor: 3,
        room: "305",
        contactName: "张三",
        phone: "13800138000",
        isDefault: true,
      },
      deps,
    );

    expect(address.buildingName).toBe("1栋");
    expect(address.phoneLast4).toBe("8000");
    expect(address.phoneMasked).toBe("*******8000");
    expect(address.isDefault).toBe(true);

    const stored = [...repository.addresses.values()][0];
    expect(stored?.phoneCiphertext).not.toContain("13800138000");
  });

  it("rejects a floor or room outside the building layout", async () => {
    const { deps } = createFixture();

    await expect(
      createAddress(
        "user-1",
        {
          buildingId: "building-1",
          floor: 7,
          room: "701",
          contactName: "张三",
          phone: "13800138000",
          isDefault: false,
        },
        deps,
      ),
    ).rejects.toMatchObject({ code: "INVALID_FLOOR" });

    await expect(
      createAddress(
        "user-1",
        {
          buildingId: "building-1",
          floor: 3,
          room: "329",
          contactName: "张三",
          phone: "13800138000",
          isDefault: false,
        },
        deps,
      ),
    ).rejects.toMatchObject({ code: "INVALID_ROOM" });
  });

  it("keeps only one default address", async () => {
    const { deps } = createFixture();
    const first = await createAddress(
      "user-1",
      {
        buildingId: "building-1",
        floor: 1,
        room: "102",
        contactName: "张三",
        phone: "13800138000",
        isDefault: true,
      },
      deps,
    );
    const second = await createAddress(
      "user-1",
      {
        buildingId: "building-4",
        floor: 7,
        room: "714",
        contactName: "张三",
        phone: "13800138001",
        isDefault: true,
      },
      deps,
    );

    const addresses = await listAddresses("user-1", deps);
    expect(addresses).toHaveLength(2);
    expect(addresses.find((address) => address.id === first.id)?.isDefault).toBe(
      false,
    );
    expect(second.isDefault).toBe(true);
  });

  it("updates without replacing the phone when it is omitted", async () => {
    const { repository, deps } = createFixture();
    const created = await createAddress(
      "user-1",
      {
        buildingId: "building-1",
        floor: 2,
        room: "205",
        contactName: "张三",
        phone: "13800138000",
        isDefault: false,
      },
      deps,
    );
    const before = repository.addresses.get(created.id);
    const updated = await updateAddress(
      "user-1",
      created.id,
      { contactName: "李四" } satisfies AddressUpdateInput,
      deps,
    );

    expect(updated.contactName).toBe("李四");
    expect(repository.addresses.get(created.id)?.phoneCiphertext).toBe(
      before?.phoneCiphertext,
    );
  });

  it("sets default, disables addresses and rejects other users", async () => {
    const { deps } = createFixture();
    const created = await createAddress(
      "user-1",
      {
        buildingId: "building-1",
        floor: 4,
        room: "405",
        contactName: "张三",
        phone: "13800138000",
        isDefault: false,
      },
      deps,
    );

    await setDefaultAddress("user-1", created.id, deps);
    expect((await listAddresses("user-1", deps))[0]?.isDefault).toBe(true);

    await expect(setDefaultAddress("user-2", created.id, deps)).rejects.toBeInstanceOf(
      DomainError,
    );

    await disableAddress("user-1", created.id, deps);
    expect(await listAddresses("user-1", deps)).toHaveLength(0);
  });
});

import type { UserAddressStatus } from "@/lib/db/schema/enums";

export interface BuildingRecord {
  readonly id: string;
  readonly name: string;
  readonly sortOrder: number;
  readonly floorCount: number;
  readonly status: "active" | "disabled";
  readonly downstairsEnabled: boolean;
  readonly doorEnabled: boolean;
}

export interface AddressRecord {
  readonly id: string;
  readonly userId: string;
  readonly buildingId: string;
  readonly buildingName: string;
  readonly floor: number;
  readonly room: string;
  readonly contactName: string;
  readonly phoneCiphertext: string;
  readonly phoneIv: string;
  readonly piiKeyVersion: number;
  readonly phoneLast4: string;
  readonly isDefault: boolean;
  readonly status: UserAddressStatus;
}

export interface AddressView {
  readonly id: string;
  readonly buildingId: string;
  readonly buildingName: string;
  readonly floor: number;
  readonly room: string;
  readonly contactName: string;
  readonly phoneLast4: string;
  readonly phoneMasked: string;
  readonly isDefault: boolean;
}

export interface AddressCreateInput {
  readonly buildingId: string;
  readonly floor: number;
  readonly room: string;
  readonly contactName: string;
  readonly phone: string;
  readonly isDefault: boolean;
}

export interface AddressUpdateInput {
  readonly buildingId?: string;
  readonly floor?: number;
  readonly room?: string;
  readonly contactName?: string;
  readonly phone?: string;
  readonly isDefault?: boolean;
}

export interface EncryptedPhone {
  readonly ciphertext: string;
  readonly iv: string;
  readonly keyVersion: number;
  readonly last4: string;
}

export interface AddressRepository {
  findBuilding(buildingId: string): Promise<BuildingRecord | null>;
  listBuildings(): Promise<BuildingRecord[]>;
  listAddresses(userId: string): Promise<AddressRecord[]>;
  findAddress(userId: string, addressId: string): Promise<AddressRecord | null>;
  createAddress(input: {
    userId: string;
    buildingId: string;
    floor: number;
    room: string;
    contactName: string;
    phone: EncryptedPhone;
    isDefault: boolean;
  }): Promise<AddressRecord>;
  updateAddress(input: {
    userId: string;
    addressId: string;
    buildingId: string;
    floor: number;
    room: string;
    contactName: string;
    phone: EncryptedPhone | null;
    isDefault: boolean | null;
  }): Promise<AddressRecord | null>;
  disableAddress(userId: string, addressId: string): Promise<boolean>;
  setDefaultAddress(
    userId: string,
    addressId: string,
  ): Promise<AddressRecord | null>;
}

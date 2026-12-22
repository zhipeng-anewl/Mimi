import { roomsForFloor } from "@/lib/modules/areas/catalog";
import {
  encryptSecret,
  type SecretBoxKeyring,
} from "@/lib/modules/privacy/secret-box";
import { DomainError } from "@/lib/shared/errors";

import type {
  AddressCreateInput,
  AddressRecord,
  AddressRepository,
  AddressUpdateInput,
  AddressView,
  BuildingRecord,
  EncryptedPhone,
} from "./types";

const PHONE_PATTERN = /^1[3-9]\d{9}$/;

export interface AddressServiceDependencies {
  readonly repository: AddressRepository;
  readonly piiKeyring: SecretBoxKeyring;
}

function maskPhone(last4: string): string {
  return `*******${last4}`;
}

function toView(record: AddressRecord): AddressView {
  return {
    id: record.id,
    buildingId: record.buildingId,
    buildingName: record.buildingName,
    floor: record.floor,
    room: record.room,
    contactName: record.contactName,
    phoneLast4: record.phoneLast4,
    phoneMasked: maskPhone(record.phoneLast4),
    isDefault: record.isDefault,
  };
}

function normalizeContactName(value: string): string {
  const name = value.trim();

  if (name.length === 0 || name.length > 80) {
    throw new DomainError(
      "INVALID_CONTACT_NAME",
      "联系人姓名不能为空且不能超过 80 字",
      400,
    );
  }

  return name;
}

function assertPhone(phone: string): string {
  const normalized = phone.replace(/\s/g, "");

  if (!PHONE_PATTERN.test(normalized)) {
    throw new DomainError("INVALID_PHONE", "请输入正确的 11 位手机号", 400);
  }

  return normalized;
}

function assertLocation(
  building: BuildingRecord,
  floor: number,
  room: string,
): void {
  if (building.status !== "active") {
    throw new DomainError("BUILDING_UNAVAILABLE", "该楼栋暂不可用", 400);
  }

  if (!Number.isInteger(floor) || floor < 1 || floor > building.floorCount) {
    throw new DomainError(
      "INVALID_FLOOR",
      `楼层必须在 1-${building.floorCount} 之间`,
      400,
    );
  }

  if (!roomsForFloor(floor).includes(room)) {
    throw new DomainError(
      "INVALID_ROOM",
      `房间号 ${room} 不属于 ${building.name} ${floor} 层`,
      400,
    );
  }
}

function encryptPhone(
  phone: string,
  keyring: SecretBoxKeyring,
): EncryptedPhone {
  const normalized = assertPhone(phone);
  const encrypted = encryptSecret(normalized, keyring);

  return {
    ciphertext: encrypted.ciphertext,
    iv: encrypted.iv,
    keyVersion: encrypted.keyVersion,
    last4: normalized.slice(-4),
  };
}

async function getAvailableBuilding(
  repository: AddressRepository,
  buildingId: string,
): Promise<BuildingRecord> {
  const building = await repository.findBuilding(buildingId);

  if (building === null) {
    throw new DomainError("BUILDING_NOT_FOUND", "楼栋不存在", 404);
  }

  return building;
}

export async function listAddresses(
  userId: string,
  deps: AddressServiceDependencies,
): Promise<AddressView[]> {
  const records = await deps.repository.listAddresses(userId);
  return records.map(toView);
}

export async function listDormBuildings(
  deps: AddressServiceDependencies,
): Promise<BuildingRecord[]> {
  return deps.repository.listBuildings();
}

export async function getAddress(
  userId: string,
  addressId: string,
  deps: AddressServiceDependencies,
): Promise<AddressView> {
  const existing = await deps.repository.findAddress(userId, addressId);

  if (existing === null || existing.status !== "active") {
    throw new DomainError("ADDRESS_NOT_FOUND", "地址不存在", 404);
  }

  return toView(existing);
}

export async function createAddress(
  userId: string,
  input: AddressCreateInput,
  deps: AddressServiceDependencies,
): Promise<AddressView> {
  const building = await getAvailableBuilding(deps.repository, input.buildingId);
  const contactName = normalizeContactName(input.contactName);
  const floor = input.floor;
  const room = input.room.trim();
  assertLocation(building, floor, room);

  const phone = encryptPhone(input.phone, deps.piiKeyring);
  const record = await deps.repository.createAddress({
    userId,
    buildingId: building.id,
    floor,
    room,
    contactName,
    phone,
    isDefault: input.isDefault,
  });

  return toView(record);
}

export async function updateAddress(
  userId: string,
  addressId: string,
  input: AddressUpdateInput,
  deps: AddressServiceDependencies,
): Promise<AddressView> {
  const existing = await deps.repository.findAddress(userId, addressId);

  if (existing === null || existing.status !== "active") {
    throw new DomainError("ADDRESS_NOT_FOUND", "地址不存在", 404);
  }

  const buildingId = input.buildingId ?? existing.buildingId;
  const building = await getAvailableBuilding(deps.repository, buildingId);
  const floor = input.floor ?? existing.floor;
  const room = (input.room ?? existing.room).trim();
  const contactName = normalizeContactName(
    input.contactName ?? existing.contactName,
  );
  assertLocation(building, floor, room);

  const phone =
    input.phone === undefined
      ? null
      : encryptPhone(input.phone, deps.piiKeyring);

  const record = await deps.repository.updateAddress({
    userId,
    addressId,
    buildingId: building.id,
    floor,
    room,
    contactName,
    phone,
    isDefault: input.isDefault ?? null,
  });

  if (record === null) {
    throw new DomainError("ADDRESS_NOT_FOUND", "地址不存在", 404);
  }

  return toView(record);
}

export async function setDefaultAddress(
  userId: string,
  addressId: string,
  deps: AddressServiceDependencies,
): Promise<AddressView> {
  const existing = await deps.repository.findAddress(userId, addressId);

  if (existing === null || existing.status !== "active") {
    throw new DomainError("ADDRESS_NOT_FOUND", "地址不存在", 404);
  }

  const record = await deps.repository.setDefaultAddress(userId, addressId);

  if (record === null) {
    throw new DomainError("ADDRESS_NOT_FOUND", "地址不存在", 404);
  }

  return toView(record);
}

export async function disableAddress(
  userId: string,
  addressId: string,
  deps: AddressServiceDependencies,
): Promise<void> {
  const existing = await deps.repository.findAddress(userId, addressId);

  if (existing === null || existing.status !== "active") {
    throw new DomainError("ADDRESS_NOT_FOUND", "地址不存在", 404);
  }

  await deps.repository.disableAddress(userId, addressId);
}

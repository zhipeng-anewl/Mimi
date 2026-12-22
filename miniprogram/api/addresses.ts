import { request } from "../utils/request";

export interface DormFloorOption {
  floor: number;
  rooms: string[];
}

export interface DormBuildingOption {
  id: string;
  name: string;
  floorCount: number;
  downstairsEnabled: boolean;
  doorEnabled: boolean;
  floors: DormFloorOption[];
}

export interface DormBuildingsResult {
  campus: { name: string };
  zone: { name: string };
  buildings: DormBuildingOption[];
}

export interface AddressView {
  id: string;
  buildingId: string;
  buildingName: string;
  floor: number;
  room: string;
  contactName: string;
  phoneLast4: string;
  phoneMasked: string;
  isDefault: boolean;
}

export interface AddressCreateInput {
  buildingId: string;
  floor: number;
  room: string;
  contactName: string;
  phone: string;
  isDefault: boolean;
}

export type AddressUpdateInput = Partial<AddressCreateInput>;

export function fetchDormBuildings(
  token: string,
): Promise<DormBuildingsResult> {
  return request<DormBuildingsResult>({
    path: "/api/v1/dorm-buildings",
    token,
  });
}

export async function fetchAddresses(token: string): Promise<AddressView[]> {
  const result = await request<{ addresses: AddressView[] }>({
    path: "/api/v1/addresses",
    token,
  });

  return result.addresses;
}

export async function fetchAddress(
  token: string,
  addressId: string,
): Promise<AddressView> {
  const result = await request<{ address: AddressView }>({
    path: `/api/v1/addresses/${addressId}`,
    token,
  });

  return result.address;
}

export async function createAddress(
  token: string,
  input: AddressCreateInput,
): Promise<AddressView> {
  const result = await request<{ address: AddressView }>({
    path: "/api/v1/addresses",
    method: "POST",
    data: input,
    token,
  });

  return result.address;
}

export async function updateAddress(
  token: string,
  addressId: string,
  input: AddressUpdateInput,
): Promise<AddressView> {
  const result = await request<{ address: AddressView }>({
    path: `/api/v1/addresses/${addressId}`,
    method: "PUT",
    data: input,
    token,
  });

  return result.address;
}

export function deleteAddress(
  token: string,
  addressId: string,
): Promise<{ disabled: boolean }> {
  return request<{ disabled: boolean }>({
    path: `/api/v1/addresses/${addressId}`,
    method: "DELETE",
    token,
  });
}

export async function setDefaultAddress(
  token: string,
  addressId: string,
): Promise<AddressView> {
  const result = await request<{ address: AddressView }>({
    path: `/api/v1/addresses/${addressId}/default`,
    method: "POST",
    token,
  });

  return result.address;
}

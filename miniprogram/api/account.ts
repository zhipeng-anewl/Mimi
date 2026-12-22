import { request } from "../utils/request";

export type MerchantStatus =
  | "pending"
  | "active"
  | "suspended"
  | "closed"
  | "rejected";

export type CourierStatus = "pending" | "approved" | "rejected" | "suspended";

export interface AccountMerchant {
  id: string;
  name: string;
  status: MerchantStatus;
}

export interface AccountCourier {
  status: CourierStatus;
  availabilityStatus: "online" | "offline";
}

export interface AccountRoles {
  activeRole: string;
  roles: string[];
  merchant: AccountMerchant | null;
  courier: AccountCourier | null;
}

export function fetchAccountRoles(token: string): Promise<AccountRoles> {
  return request<AccountRoles>({ path: "/api/v1/me/roles", token });
}

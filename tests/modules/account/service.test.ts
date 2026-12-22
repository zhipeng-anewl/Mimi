import { describe, expect, it } from "vitest";

import { getAccountRoles } from "@/lib/modules/account/service";
import type { MerchantView } from "@/lib/modules/merchants/types";

const merchantView: MerchantView = {
  id: "merchant-1",
  name: "示例档口",
  description: "黄焖鸡、盖饭和饮品",
  logoFileId: null,
  pickupPointId: null,
  status: "active",
  acceptingOrders: true,
  prepMinutes: 15,
  minOrderCents: 1500,
  packFeeCents: 100,
  supportsSelfDelivery: true,
  supportsPlatformDelivery: true,
  contactPhoneMasked: "138****7585",
};

describe("account service", () => {
  it("returns merchant and courier qualification status", async () => {
    const result = await getAccountRoles(
      {
        userId: "user-1",
        roles: ["customer", "merchant"],
        activeRole: "customer",
      },
      {
        async findMerchant() {
          return merchantView;
        },
        async findCourier() {
          return {
            id: "courier-1",
            userId: "user-1",
            zoneId: "zone-1",
            status: "approved",
            availabilityStatus: "offline",
            activeTaskLimit: 1,
            realName: null,
            phone: null,
            studentNo: null,
            school: null,
            college: null,
            major: null,
            createdAt: new Date("2026-11-21T00:00:00.000Z"),
            updatedAt: new Date("2026-11-21T00:00:00.000Z"),
          };
        },
      },
    );

    expect(result.activeRole).toBe("customer");
    expect(result.roles).toEqual(["customer", "merchant"]);
    expect(result.merchant).toEqual({
      id: "merchant-1",
      name: "示例档口",
      status: "active",
    });
    expect(result.courier).toEqual({
      status: "approved",
      availabilityStatus: "offline",
    });
  });

  it("returns nulls when the user has no merchant or courier record", async () => {
    const result = await getAccountRoles(
      { userId: "user-2", roles: ["customer"], activeRole: "customer" },
      {
        async findMerchant() {
          return null;
        },
        async findCourier() {
          return null;
        },
      },
    );

    expect(result.merchant).toBeNull();
    expect(result.courier).toBeNull();
  });
});

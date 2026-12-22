import { describe, expect, it } from "vitest";

import { courierRoleSyncFor } from "@/lib/modules/delivery/courier-role";

describe("courier role sync", () => {
  it("grants the courier role when approved", () => {
    expect(courierRoleSyncFor("approved")).toEqual({ status: "active" });
  });

  it("suspends the courier role when the profile is suspended", () => {
    expect(courierRoleSyncFor("suspended")).toEqual({ status: "suspended" });
  });

  it("does not write a role row for pending or rejected profiles", () => {
    expect(courierRoleSyncFor("pending")).toBeNull();
    expect(courierRoleSyncFor("rejected")).toBeNull();
  });
});

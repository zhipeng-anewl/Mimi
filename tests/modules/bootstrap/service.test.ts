import { describe, expect, it } from "vitest";

import { getBootstrap } from "@/lib/modules/bootstrap/service";

describe("bootstrap service", () => {
  it("combines active area, agreements and feature flags", async () => {
    const result = await getBootstrap(
      {
        async getActiveCampus() {
          return { id: "campus-1", name: "示例大学示例校区" };
        },
        async getActiveZone() {
          return { id: "zone-1", name: "示例公寓" };
        },
        async getPublishedAgreements() {
          return { user: "2026-11-17", privacy: "2026-11-17" };
        },
        async getFeatureFlags() {
          return { new_orders_enabled: true };
        },
      },
      new Date("2026-11-17T02:00:00.000Z"),
    );

    expect(result.campus?.name).toBe("示例大学示例校区");
    expect(result.zone?.name).toBe("示例公寓");
    expect(result.agreementVersions.user).toBe("2026-11-17");
    expect(result.features.new_orders_enabled).toBe(true);
    expect(result.serverTime).toBe("2026-11-17T02:00:00.000Z");
  });
});

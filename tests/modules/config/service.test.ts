import { describe, expect, it } from "vitest";

import { createConfigService } from "@/lib/modules/config/service";
import { ConfigurationError } from "@/lib/shared/errors";

describe("platform config service", () => {
  it("returns defaults when no overrides exist", async () => {
    const service = createConfigService({
      repository: { loadOverrides: async () => new Map() },
    });

    await expect(service.get("payment.expiry_minutes")).resolves.toBe(15);
    const all = await service.getAll();
    expect(all["delivery.max_active_tasks_per_courier"]).toBe(1);
  });

  it("merges database overrides with defaults", async () => {
    const service = createConfigService({
      repository: {
        loadOverrides: async () =>
          new Map<string, unknown>([
            ["payment.expiry_minutes", 30],
            ["after_sale.window_hours", 48],
          ]),
      },
    });

    await expect(service.get("payment.expiry_minutes")).resolves.toBe(30);
    await expect(service.get("after_sale.window_hours")).resolves.toBe(48);
    await expect(service.get("merchant.accept_timeout_minutes")).resolves.toBe(
      5,
    );
  });

  it("rejects an override with the wrong type", async () => {
    const service = createConfigService({
      repository: {
        loadOverrides: async () =>
          new Map<string, unknown>([["payment.expiry_minutes", "30"]]),
      },
    });

    await expect(service.get("payment.expiry_minutes")).rejects.toBeInstanceOf(
      ConfigurationError,
    );
  });

  it("caches values and falls back to the last successful snapshot", async () => {
    let now = 1_000;
    let loadCount = 0;
    let shouldFail = false;
    const service = createConfigService({
      repository: {
        loadOverrides: async () => {
          loadCount += 1;

          if (shouldFail) {
            throw new Error("database unavailable");
          }

          return new Map<string, unknown>([["payment.expiry_minutes", 20]]);
        },
      },
      now: () => now,
      ttlMs: 30_000,
    });

    await expect(service.get("payment.expiry_minutes")).resolves.toBe(20);
    now += 1_000;
    await expect(service.get("payment.expiry_minutes")).resolves.toBe(20);
    expect(loadCount).toBe(1);

    shouldFail = true;
    now += 31_000;
    await expect(service.get("payment.expiry_minutes")).resolves.toBe(20);
  });
});

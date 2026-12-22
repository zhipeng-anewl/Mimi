import { describe, expect, it } from "vitest";

import {
  assertOrderTransition,
  canOrderTransition,
  findOrderTransition,
} from "@/lib/modules/orders/state-machine";
import { DomainError } from "@/lib/shared/errors";

describe("order state machine", () => {
  it("allows the happy path from payment to completion", () => {
    expect(
      findOrderTransition("pending_payment", "payment_succeeded", "payment_provider")
        ?.to,
    ).toBe("pending_acceptance");
    expect(
      findOrderTransition("pending_acceptance", "merchant_accept", "merchant")?.to,
    ).toBe("preparing");
    expect(
      findOrderTransition("preparing", "merchant_ready", "merchant")?.to,
    ).toBe("ready");
    expect(canOrderTransition("ready", "courier_pickup", "courier")).toBe(true);
    expect(
      findOrderTransition("delivering", "deliver_complete", "courier")?.to,
    ).toBe("completed");
  });

  it("prevents customers from cancelling after pickup", () => {
    expect(canOrderTransition("delivering", "admin_force_cancel", "customer")).toBe(
      false,
    );
    expect(canOrderTransition("ready", "admin_force_cancel", "admin")).toBe(true);
  });

  it("only allows the merchant to start a self-delivery order", () => {
    expect(
      canOrderTransition("ready", "merchant_start_delivery", "merchant"),
    ).toBe(true);
    expect(canOrderTransition("ready", "merchant_start_delivery", "courier")).toBe(
      false,
    );
  });

  it("throws a typed domain error for invalid transitions", () => {
    expect(() =>
      assertOrderTransition("completed", "merchant_accept", "merchant"),
    ).toThrow(DomainError);
  });
});

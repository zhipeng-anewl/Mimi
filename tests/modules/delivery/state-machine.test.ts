import { describe, expect, it } from "vitest";

import {
  assertDeliveryTaskTransition,
  canDeliveryTaskTransition,
  findDeliveryTaskTransition,
} from "@/lib/modules/delivery/state-machine";
import { DomainError } from "@/lib/shared/errors";

describe("delivery task state machine", () => {
  it("allows courier pickup and completion", () => {
    expect(
      findDeliveryTaskTransition("available", "accept", "courier")?.to,
    ).toBe("accepted");
    expect(
      findDeliveryTaskTransition("accepted", "pickup", "courier")?.to,
    ).toBe("picked_up");
    expect(
      findDeliveryTaskTransition("picked_up", "start_delivery", "courier")?.to,
    ).toBe("delivering");
    expect(
      findDeliveryTaskTransition("delivering", "complete", "courier")?.to,
    ).toBe("completed");
  });

  it("allows merchant self-delivery to skip pickup", () => {
    expect(
      findDeliveryTaskTransition("accepted", "start_delivery", "merchant")?.to,
    ).toBe("delivering");
  });

  it("prevents a courier from cancelling a picked-up task", () => {
    expect(canDeliveryTaskTransition("picked_up", "cancel", "courier")).toBe(
      false,
    );
    expect(canDeliveryTaskTransition("picked_up", "cancel", "admin")).toBe(true);
  });

  it("supports issue resolution branches", () => {
    expect(
      findDeliveryTaskTransition("delivering", "report_issue", "courier")?.to,
    ).toBe("issue_pending");
    expect(
      findDeliveryTaskTransition(
        "issue_pending",
        "resolve_issue_resume",
        "admin",
      )?.to,
    ).toBe("delivering");
    expect(
      findDeliveryTaskTransition(
        "issue_pending",
        "resolve_issue_cancel",
        "admin",
      )?.to,
    ).toBe("cancelled");
  });

  it("throws a typed domain error for invalid transitions", () => {
    expect(() =>
      assertDeliveryTaskTransition("expired", "accept", "courier"),
    ).toThrow(DomainError);
  });
});

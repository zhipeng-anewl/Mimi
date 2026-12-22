import { describe, expect, it } from "vitest";

import {
  addCents,
  formatCents,
  multiplyCents,
  subtractCents,
  toCents,
} from "@/lib/shared/money";

describe("money", () => {
  it("rejects non-integer cents", () => {
    expect(() => toCents(12.5)).toThrow(RangeError);
    expect(() => toCents(Number.NaN)).toThrow(RangeError);
  });

  it("adds and subtracts cents without floating point drift", () => {
    const total = addCents(toCents(1999), toCents(1));

    expect(total).toBe(2000);
    expect(formatCents(total)).toBe("20.00");
    expect(subtractCents(total, toCents(1))).toBe(1999);
  });

  it("multiplies unit price by quantity", () => {
    expect(multiplyCents(toCents(1250), 3)).toBe(3750);
    expect(() => multiplyCents(toCents(1250), -1)).toThrow(RangeError);
  });

  it("formats negative adjustments", () => {
    expect(formatCents(toCents(-50))).toBe("-0.50");
  });
});

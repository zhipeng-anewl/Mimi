import { describe, expect, it } from "vitest";

import {
  buildTotpUri,
  generateTotpSecret,
  generateTotpToken,
  verifyTotpToken,
} from "@/lib/modules/auth/totp";

describe("TOTP", () => {
  it("generates a 6 digit token and verifies it", () => {
    const secret = generateTotpSecret();
    const timestamp = 1_800_000_000_000;
    const token = generateTotpToken(secret, timestamp);

    expect(token).toMatch(/^\d{6}$/);
    expect(verifyTotpToken({ secret, token, timestamp })).toEqual({
      valid: true,
      counter: expect.any(Number),
    });
  });

  it("rejects a reused token when the last counter is supplied", () => {
    const secret = generateTotpSecret();
    const timestamp = 1_800_000_000_000;
    const token = generateTotpToken(secret, timestamp);
    const first = verifyTotpToken({ secret, token, timestamp });

    expect(first.valid).toBe(true);
    expect(
      verifyTotpToken({
        secret,
        token,
        timestamp,
        lastCounter: first.counter ?? null,
      }).valid,
    ).toBe(false);
  });

  it("rejects malformed tokens", () => {
    const secret = generateTotpSecret();

    expect(verifyTotpToken({ secret, token: "123" }).valid).toBe(false);
    expect(verifyTotpToken({ secret, token: "abcdef" }).valid).toBe(false);
  });

  it("builds an otpauth URI for authenticator enrollment", () => {
    const secret = generateTotpSecret();
    const uri = buildTotpUri(secret, "admin");

    expect(uri.startsWith("otpauth://totp/")).toBe(true);
    expect(uri).toContain("issuer=Mimi");
    expect(uri).toContain("secret=");
  });
});

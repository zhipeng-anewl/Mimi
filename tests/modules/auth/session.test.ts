import { describe, expect, it } from "vitest";

import {
  buildAdminSessionCookie,
  buildClearAdminSessionCookie,
  hashSessionToken,
  issueOpaqueToken,
  readCookie,
  tokensEqual,
  verifyCsrfToken,
} from "@/lib/modules/auth/session";

describe("admin session primitives", () => {
  it("issues an opaque token and stores only its hash", () => {
    const issued = issueOpaqueToken();

    expect(issued.token.length).toBeGreaterThan(30);
    expect(issued.tokenHash).toHaveLength(64);
    expect(issued.tokenHash).not.toBe(issued.token);
    expect(hashSessionToken(issued.token)).toBe(issued.tokenHash);
  });

  it("compares tokens without early exit", () => {
    expect(tokensEqual("same", "same")).toBe(true);
    expect(tokensEqual("same", "different")).toBe(false);
  });

  it("parses a cookie header and builds secure attributes", () => {
    const cookie = "a=1; mimi_admin_session=token-value; b=2";

    expect(readCookie(cookie, "mimi_admin_session")).toBe("token-value");
    expect(readCookie(cookie, "missing")).toBeNull();

    const built = buildAdminSessionCookie(
      "token-value",
      new Date("2026-11-17T10:00:00.000Z"),
      true,
      new Date("2026-11-17T02:00:00.000Z"),
    );

    expect(built).toContain("HttpOnly");
    expect(built).toContain("Secure");
    expect(built).toContain("SameSite=Strict");
    expect(buildClearAdminSessionCookie(false)).toContain("Max-Age=0");
  });

  it("verifies CSRF tokens against a stored hash", () => {
    const csrf = issueOpaqueToken();

    expect(verifyCsrfToken(csrf.token, csrf.tokenHash)).toBe(true);
    expect(verifyCsrfToken("wrong", csrf.tokenHash)).toBe(false);
    expect(verifyCsrfToken(null, csrf.tokenHash)).toBe(false);
  });
});

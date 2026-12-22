import { describe, expect, it } from "vitest";

import {
  assertPasswordPolicy,
  hashPassword,
  verifyPassword,
  verifyWithDummyHash,
} from "@/lib/modules/auth/password";

describe("admin password", () => {
  it("enforces the minimum password length", () => {
    expect(() => assertPasswordPolicy("short")).toThrow("至少需要 12 位");
  });

  it("hashes with Argon2id and verifies the password", async () => {
    const password = "correct horse battery staple";
    const passwordHash = await hashPassword(password);

    expect(passwordHash.startsWith("$argon2id$")).toBe(true);
    await expect(verifyPassword(passwordHash, password)).resolves.toBe(true);
    await expect(verifyPassword(passwordHash, "wrong password")).resolves.toBe(
      false,
    );
  });

  it("performs a dummy verification for unknown users", async () => {
    await expect(verifyWithDummyHash("anything")).resolves.toBeUndefined();
  });
});

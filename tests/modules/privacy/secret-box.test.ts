import { describe, expect, it } from "vitest";

import {
  createSecretBoxKeyring,
  decryptSecret,
  encryptSecret,
  parseSecretBoxKeyringJson,
} from "@/lib/modules/privacy/secret-box";
import { ConfigurationError } from "@/lib/shared/errors";

const KEY_V1 = Buffer.alloc(32, 7).toString("base64");
const KEY_V2 = Buffer.alloc(32, 9).toString("base64");

describe("secret-box", () => {
  it("encrypts and decrypts with the active key version", () => {
    const keyring = createSecretBoxKeyring({ 1: KEY_V1 }, 1);
    const encrypted = encryptSecret("JBSWY3DPEHPK3PXP", keyring);

    expect(encrypted.keyVersion).toBe(1);
    expect(encrypted.ciphertext).not.toContain("JBSWY3DP");
    expect(decryptSecret(encrypted, keyring)).toBe("JBSWY3DPEHPK3PXP");
  });

  it("decrypts historical ciphertext after key rotation", () => {
    const oldKeyring = createSecretBoxKeyring({ 1: KEY_V1 }, 1);
    const newKeyring = createSecretBoxKeyring({ 1: KEY_V1, 2: KEY_V2 }, 2);
    const encrypted = encryptSecret("historical-secret", oldKeyring);

    expect(decryptSecret(encrypted, newKeyring)).toBe("historical-secret");
  });

  it("rejects invalid key material", () => {
    expect(() => createSecretBoxKeyring({ 1: "too-short" }, 1)).toThrow(
      ConfigurationError,
    );
    expect(() =>
      parseSecretBoxKeyringJson('{"1": 123}', 1, "TEST_KEYS"),
    ).toThrow(ConfigurationError);
  });

  it("fails authentication when ciphertext is tampered", () => {
    const keyring = createSecretBoxKeyring({ 1: KEY_V1 }, 1);
    const encrypted = encryptSecret("value", keyring);
    const tampered = {
      ...encrypted,
      ciphertext: Buffer.from("tampered").toString("base64"),
    };

    expect(() => decryptSecret(tampered, keyring)).toThrow();
  });
});

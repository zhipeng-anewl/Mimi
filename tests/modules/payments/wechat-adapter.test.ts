import {
  createCipheriv,
  generateKeyPairSync,
  randomBytes,
} from "node:crypto";

import { describe, expect, it } from "vitest";

import {
  buildAuthorizationHeader,
  decryptResource,
  signRsaSha256,
  verifyCallbackSignature,
  verifyRsaSha256,
} from "@/lib/modules/payments/wechat-adapter";

const { publicKey, privateKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  publicKeyEncoding: { type: "spki", format: "pem" },
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
});

function encryptResource(
  apiV3Key: string,
  plaintext: string,
  associatedData: string,
): { nonce: string; ciphertext: string; associated_data: string } {
  const nonce = randomBytes(6).toString("hex");
  const cipher = createCipheriv(
    "aes-256-gcm",
    Buffer.from(apiV3Key, "utf8"),
    Buffer.from(nonce, "utf8"),
  );
  cipher.setAAD(Buffer.from(associatedData, "utf8"));
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
    cipher.getAuthTag(),
  ]);

  return {
    nonce,
    ciphertext: encrypted.toString("base64"),
    associated_data: associatedData,
  };
}

describe("wechat pay v3 crypto helpers", () => {
  it("signs and verifies an RSA-SHA256 message", () => {
    const message = "GET\n/v3/pay\n1700000000\nnonce\n\n";
    const signature = signRsaSha256(message, privateKey);

    expect(verifyRsaSha256(message, signature, publicKey)).toBe(true);
    expect(verifyRsaSha256(`${message}tampered`, signature, publicKey)).toBe(
      false,
    );
  });

  it("builds an authorization header containing mchid and serial", () => {
    const header = buildAuthorizationHeader({
      method: "POST",
      urlPathWithQuery: "/v3/pay/partner/transactions/jsapi",
      body: "{}",
      mchId: "1900000001",
      certSerialNo: "SERIAL123",
      privateKeyPem: privateKey,
      timestamp: 1700000000,
      nonce: "fixednonce",
    });

    expect(header).toContain('mchid="1900000001"');
    expect(header).toContain('serial_no="SERIAL123"');
    expect(header).toContain("WECHATPAY2-SHA256-RSA2048");
  });

  it("verifies a callback signature and rejects stale timestamps", () => {
    const timestamp = 1700000000;
    const nonce = "callbacknonce";
    const body = '{"id":"evt"}';
    const signature = signRsaSha256(
      `${timestamp}\n${nonce}\n${body}\n`,
      privateKey,
    );
    const headers = {
      "wechatpay-timestamp": String(timestamp),
      "wechatpay-nonce": nonce,
      "wechatpay-signature": signature,
    };

    expect(
      verifyCallbackSignature({
        headers,
        rawBody: body,
        platformPublicKeyPem: publicKey,
        nowSeconds: timestamp + 10,
      }),
    ).toBe(true);

    expect(
      verifyCallbackSignature({
        headers,
        rawBody: body,
        platformPublicKeyPem: publicKey,
        nowSeconds: timestamp + 600,
      }),
    ).toBe(false);
  });

  it("decrypts an AES-256-GCM resource with associated data", () => {
    const apiV3Key = "0123456789abcdef0123456789abcdef";
    const plaintext = JSON.stringify({ out_trade_no: "M123", trade_state: "SUCCESS" });
    const resource = encryptResource(apiV3Key, plaintext, "transaction");

    expect(decryptResource(apiV3Key, resource)).toBe(plaintext);
  });

  it("rejects a tampered ciphertext", () => {
    const apiV3Key = "0123456789abcdef0123456789abcdef";
    const resource = encryptResource(apiV3Key, "hello", "transaction");
    const tampered = {
      ...resource,
      ciphertext: Buffer.from("tampered-ciphertext-xxxx").toString("base64"),
    };

    expect(() => decryptResource(apiV3Key, tampered)).toThrow();
  });
});

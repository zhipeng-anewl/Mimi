import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
} from "node:crypto";

import { getServerEnv } from "@/lib/env";
import { ConfigurationError } from "@/lib/shared/errors";

const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;
const AUTH_TAG_BYTES = 16;
const KEY_BYTES = 32;

export interface SecretBoxKeyring {
  readonly activeVersion: number;
  readonly keys: ReadonlyMap<number, Buffer>;
}

export interface EncryptedSecret {
  readonly ciphertext: string;
  readonly iv: string;
  readonly keyVersion: number;
}

function decodeKey(encoded: string, version: number, variableName: string): Buffer {
  const key = Buffer.from(encoded, "base64");

  if (key.length !== KEY_BYTES) {
    throw new ConfigurationError(
      `${variableName} 的密钥版本 ${version} 必须是 32 字节 Base64 密钥`,
    );
  }

  return key;
}

export function createSecretBoxKeyring(
  keys: Readonly<Record<number, string>>,
  activeVersion: number,
  variableName = "密钥配置",
): SecretBoxKeyring {
  const decoded = new Map<number, Buffer>();

  for (const [rawVersion, encoded] of Object.entries(keys)) {
    const version = Number(rawVersion);

    if (!Number.isSafeInteger(version) || version <= 0) {
      throw new ConfigurationError(`${variableName} 的密钥版本必须是正整数`);
    }

    decoded.set(version, decodeKey(encoded, version, variableName));
  }

  if (!decoded.has(activeVersion)) {
    throw new ConfigurationError(
      `${variableName} 缺少当前生效版本 ${activeVersion}`,
    );
  }

  return { activeVersion, keys: decoded };
}

export function parseSecretBoxKeyringJson(
  json: string,
  activeVersion: number,
  variableName: string,
): SecretBoxKeyring {
  let parsed: unknown;

  try {
    parsed = JSON.parse(json);
  } catch {
    throw new ConfigurationError(`${variableName} 不是合法 JSON`);
  }

  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new ConfigurationError(`${variableName} 必须是版本到密钥的 JSON 对象`);
  }

  const keys: Record<number, string> = {};

  for (const [key, value] of Object.entries(parsed)) {
    if (typeof value !== "string") {
      throw new ConfigurationError(`${variableName} 的版本 ${key} 必须是字符串`);
    }

    keys[Number(key)] = value;
  }

  return createSecretBoxKeyring(keys, activeVersion, variableName);
}

export function encryptSecret(
  plaintext: string,
  keyring: SecretBoxKeyring,
): EncryptedSecret {
  const key = keyring.keys.get(keyring.activeVersion);

  if (key === undefined) {
    throw new ConfigurationError("当前密钥版本不可用");
  }

  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
    cipher.getAuthTag(),
  ]);

  return {
    ciphertext: encrypted.toString("base64"),
    iv: iv.toString("base64"),
    keyVersion: keyring.activeVersion,
  };
}

export function decryptSecret(
  secret: EncryptedSecret,
  keyring: SecretBoxKeyring,
): string {
  const key = keyring.keys.get(secret.keyVersion);

  if (key === undefined) {
    throw new ConfigurationError(`密钥版本 ${secret.keyVersion} 不可用`);
  }

  const payload = Buffer.from(secret.ciphertext, "base64");
  const iv = Buffer.from(secret.iv, "base64");

  if (payload.length <= AUTH_TAG_BYTES || iv.length !== IV_BYTES) {
    throw new ConfigurationError("密文格式不正确");
  }

  const encrypted = payload.subarray(0, payload.length - AUTH_TAG_BYTES);
  const authTag = payload.subarray(payload.length - AUTH_TAG_BYTES);
  const decipher = createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);

  return Buffer.concat([
    decipher.update(encrypted),
    decipher.final(),
  ]).toString("utf8");
}

function loadKeyring(
  json: string | undefined,
  activeVersion: number,
  variableName: string,
): SecretBoxKeyring {
  if (json === undefined) {
    throw new ConfigurationError(`环境变量 ${variableName} 未配置`);
  }

  return parseSecretBoxKeyringJson(json, activeVersion, variableName);
}

export function loadAdminMfaKeyring(): SecretBoxKeyring {
  const env = getServerEnv();

  return loadKeyring(
    env.ADMIN_MFA_SECRET_KEYS,
    env.ADMIN_MFA_ACTIVE_VERSION,
    "ADMIN_MFA_SECRET_KEYS",
  );
}

export function loadPiiKeyring(): SecretBoxKeyring {
  const env = getServerEnv();

  return loadKeyring(
    env.PII_ENCRYPTION_KEYS,
    env.PII_ENCRYPTION_ACTIVE_VERSION,
    "PII_ENCRYPTION_KEYS",
  );
}

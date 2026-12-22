import { z } from "zod";

import { ConfigurationError } from "@/lib/shared/errors";

const optionalString = z.preprocess(
  (value) => (value === "" || value === undefined ? undefined : value),
  z.string().min(1).optional(),
);

const serverEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: optionalString,
  SESSION_SECRET: optionalString,
  ADMIN_SESSION_SECRET: optionalString,
  ADMIN_MFA_SECRET_KEYS: optionalString,
  ADMIN_MFA_ACTIVE_VERSION: z.coerce.number().int().positive().default(1),
  PII_ENCRYPTION_KEYS: optionalString,
  PII_ENCRYPTION_ACTIVE_VERSION: z.coerce.number().int().positive().default(1),
  WECHAT_APP_ID: optionalString,
  WECHAT_APP_SECRET: optionalString,
  WECHAT_PAY_MODE: z.enum(["service_provider"]).default("service_provider"),
  WECHAT_PAY_SP_MCH_ID: optionalString,
  WECHAT_PAY_SP_CERT_SERIAL_NO: optionalString,
  WECHAT_PAY_SP_PRIVATE_KEY: optionalString,
  WECHAT_PAY_API_V3_KEY: optionalString,
  WECHAT_PAY_PLATFORM_PUBLIC_KEY: optionalString,
  WECHAT_PAY_NOTIFY_URL: optionalString,
  WECHAT_PAY_REFUND_NOTIFY_URL: optionalString,
  WECHAT_PAY_SIMULATION: z.enum(["true", "false"]).optional(),
  INTERNAL_JOB_SECRET: optionalString,
  APP_BASE_URL: z.string().min(1).default("http://localhost:3000"),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

let cachedEnv: ServerEnv | null = null;

export function getServerEnv(): ServerEnv {
  if (cachedEnv === null) {
    cachedEnv = serverEnvSchema.parse(process.env);
  }

  return cachedEnv;
}

export function requireEnvString(key: keyof ServerEnv): string {
  const value = getServerEnv()[key];

  if (typeof value !== "string" || value.length === 0) {
    throw new ConfigurationError(`环境变量 ${String(key)} 未配置`);
  }

  return value;
}

export function resetEnvCacheForTests(): void {
  cachedEnv = null;
}

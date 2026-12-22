import { ConfigurationError } from "@/lib/shared/errors";

import {
  CONFIG_DEFINITIONS,
  type ConfigKey,
  type ConfigRecord,
  type ConfigValueFor,
} from "./defaults";

export interface ConfigRepository {
  loadOverrides(): Promise<ReadonlyMap<string, unknown>>;
}

export interface ConfigServiceOptions {
  readonly repository: ConfigRepository;
  readonly now?: () => number;
  readonly ttlMs?: number;
}

export interface ConfigService {
  get<K extends ConfigKey>(key: K): Promise<ConfigValueFor<K>>;
  getAll(): Promise<ConfigRecord>;
  invalidate(): void;
}

const DEFAULT_TTL_MS = 30_000;
const CONFIG_KEYS = Object.keys(CONFIG_DEFINITIONS) as ConfigKey[];

export function validateConfigValue(key: ConfigKey, raw: unknown): unknown {
  return parseConfigValue(key, CONFIG_DEFINITIONS[key].valueType, raw);
}

function parseConfigValue(
  key: ConfigKey,
  valueType: string,
  raw: unknown,
): unknown {
  switch (valueType) {
    case "integer":
      if (typeof raw === "number" && Number.isSafeInteger(raw)) {
        return raw;
      }
      break;
    case "decimal":
      if (typeof raw === "number" && Number.isFinite(raw)) {
        return raw;
      }
      break;
    case "boolean":
      if (typeof raw === "boolean") {
        return raw;
      }
      break;
    case "string":
      if (typeof raw === "string") {
        return raw;
      }
      break;
    case "json":
      if (raw !== undefined) {
        return raw;
      }
      break;
    default:
      break;
  }

  throw new ConfigurationError(`配置项 ${key} 的值类型不合法`);
}

function buildRecord(
  overrides: ReadonlyMap<string, unknown>,
): ConfigRecord {
  const record = {} as ConfigRecord;
  const mutableRecord = record as Record<ConfigKey, unknown>;

  for (const key of CONFIG_KEYS) {
    const definition = CONFIG_DEFINITIONS[key];
    const raw = overrides.get(key);

    mutableRecord[key] =
      raw === undefined
        ? definition.defaultValue
        : parseConfigValue(key, definition.valueType, raw);
  }

  return record;
}

export function createConfigService(
  options: ConfigServiceOptions,
): ConfigService {
  const now = options.now ?? Date.now;
  const ttlMs = options.ttlMs ?? DEFAULT_TTL_MS;
  let cache: { record: ConfigRecord; loadedAt: number } | null = null;

  async function loadRecord(force: boolean): Promise<ConfigRecord> {
    if (!force && cache !== null && now() - cache.loadedAt < ttlMs) {
      return cache.record;
    }

    try {
      const overrides = await options.repository.loadOverrides();
      const record = Object.freeze(buildRecord(overrides));
      cache = { record, loadedAt: now() };
      return record;
    } catch (error) {
      if (cache !== null) {
        return cache.record;
      }

      throw error;
    }
  }

  return {
    async get(key) {
      const record = await loadRecord(false);
      return record[key];
    },

    async getAll() {
      return loadRecord(false);
    },

    invalidate() {
      cache = null;
    },
  };
}

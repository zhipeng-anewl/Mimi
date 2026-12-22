import {
  CONFIG_DEFINITIONS,
  type ConfigKey,
} from "./defaults";
import {
  listPlatformSettings,
  updatePlatformSetting,
  type PlatformSettingRow,
} from "./admin-repository";
import { getConfigService } from "./singleton";
import { validateConfigValue } from "./service";

export interface PlatformSettingView {
  readonly key: ConfigKey;
  readonly value: unknown;
  readonly defaultValue: unknown;
  readonly valueType: string;
  readonly description: string;
  readonly version: number;
  readonly updatedBy: string | null;
  readonly updatedAt: string | null;
  readonly isOverridden: boolean;
}

function mapView(
  key: ConfigKey,
  row: PlatformSettingRow | undefined,
): PlatformSettingView {
  const definition = CONFIG_DEFINITIONS[key];

  return {
    key,
    value: row?.value ?? definition.defaultValue,
    defaultValue: definition.defaultValue,
    valueType: definition.valueType,
    description: definition.description,
    version: row?.version ?? 0,
    updatedBy: row?.updatedBy ?? null,
    updatedAt: row?.updatedAt.toISOString() ?? null,
    isOverridden: row !== undefined,
  };
}

export async function listPlatformSettingViews(): Promise<
  PlatformSettingView[]
> {
  const rows = await listPlatformSettings();
  const byKey = new Map(rows.map((row) => [row.key, row]));

  return (Object.keys(CONFIG_DEFINITIONS) as ConfigKey[]).map((key) =>
    mapView(key, byKey.get(key)),
  );
}

export async function updatePlatformSettingView(input: {
  key: ConfigKey;
  value: unknown;
  expectedVersion: number;
  updatedBy: string;
  requestId: string;
  sessionId: string;
  ipHash: string | null;
}): Promise<PlatformSettingView> {
  const value = validateConfigValue(input.key, input.value);
  const row = await updatePlatformSetting({ ...input, value });
  getConfigService().invalidate();

  return mapView(input.key, row);
}

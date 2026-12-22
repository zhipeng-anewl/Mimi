import { getDb } from "@/lib/db/client";
import { platformSettings } from "@/lib/db/schema";

import type { ConfigRepository } from "./service";

export function createDrizzleConfigRepository(): ConfigRepository {
  return {
    async loadOverrides() {
      const rows = await getDb()
        .select({
          key: platformSettings.key,
          value: platformSettings.value,
        })
        .from(platformSettings);

      return new Map(rows.map((row) => [row.key, row.value]));
    },
  };
}

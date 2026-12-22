import { migrate } from "drizzle-orm/postgres-js/migrator";

import { closeDb, getDb } from "../lib/db/client";

async function main(): Promise<void> {
  await migrate(getDb(), { migrationsFolder: "./drizzle" });
  console.log("数据库迁移完成");
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });

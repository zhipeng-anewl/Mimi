import { sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";

/**
 * 枚举值来自代码常量，不是用户输入；这里必须内联字面量，
 * 否则 Drizzle 会生成 PostgreSQL DDL 不支持的 $1 占位符。
 */
export function inValues(column: AnyPgColumn, values: readonly string[]): SQL {
  const literals = values
    .map((value) => `'${value.replaceAll("'", "''")}'`)
    .join(", ");

  return sql`${column} in (${sql.raw(literals)})`;
}

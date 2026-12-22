/**
 * 开发环境性能日志：只输出标签、耗时和非敏感计数，生产环境不输出。
 */
export function logPerf(
  label: string,
  startedAt: number,
  detail?: string,
): void {
  if (process.env.NODE_ENV === "production") {
    return;
  }

  const elapsed = Date.now() - startedAt;
  console.log(
    `[perf] ${label} ${elapsed}ms${detail === undefined ? "" : ` ${detail}`}`,
  );
}

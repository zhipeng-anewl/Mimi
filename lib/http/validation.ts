import type { ZodType } from "zod";

import { ApiError } from "@/lib/http/api-error";

export async function parseJsonBody<T>(request: Request, schema: ZodType<T>): Promise<T> {
  let payload: unknown;

  try {
    payload = await request.json();
  } catch {
    throw new ApiError(400, "VALIDATION_ERROR", "请求体必须是合法 JSON");
  }

  const result = schema.safeParse(payload);

  if (!result.success) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      "请求字段不合法",
      result.error.issues.map((issue) => ({
        path: issue.path.map(String).join("."),
        reason: issue.message,
      })),
    );
  }

  return result.data;
}

/**
 * 解析可选请求体：请求体为空时返回 fallback，便于兼容不带 body 的旧客户端。
 */
export async function parseOptionalJsonBody<T>(
  request: Request,
  schema: ZodType<T>,
  fallback: T,
): Promise<T> {
  const raw = await request.text();

  if (raw.trim().length === 0) {
    return fallback;
  }

  let payload: unknown;

  try {
    payload = JSON.parse(raw) as unknown;
  } catch {
    throw new ApiError(400, "VALIDATION_ERROR", "请求体必须是合法 JSON");
  }

  const result = schema.safeParse(payload);

  if (!result.success) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      "请求字段不合法",
      result.error.issues.map((issue) => ({
        path: issue.path.map(String).join("."),
        reason: issue.message,
      })),
    );
  }

  return result.data;
}

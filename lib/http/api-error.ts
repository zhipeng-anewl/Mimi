import { ZodError } from "zod";

import { ConfigurationError, DomainError } from "@/lib/shared/errors";

export interface ApiErrorField {
  path: string;
  reason: string;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields: readonly ApiErrorField[];

  constructor(
    status: number,
    code: string,
    message: string,
    fields: readonly ApiErrorField[] = [],
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

function fromZodError(error: ZodError): ApiError {
  return new ApiError(
    400,
    "VALIDATION_ERROR",
    "请求字段不合法",
    error.issues.map((issue) => ({
      path: issue.path.map(String).join("."),
      reason: issue.message,
    })),
  );
}

export function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) {
    return error;
  }

  if (error instanceof ZodError) {
    return fromZodError(error);
  }

  if (error instanceof ConfigurationError) {
    return new ApiError(503, "SERVICE_NOT_CONFIGURED", "服务尚未完成配置");
  }

  if (error instanceof DomainError) {
    return new ApiError(error.status, error.code, error.message);
  }

  return new ApiError(500, "INTERNAL_ERROR", "服务暂时不可用");
}

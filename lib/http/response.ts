import { NextResponse } from "next/server";

import { toApiError } from "@/lib/http/api-error";
import { newRequestId } from "@/lib/shared/id";

const REQUEST_ID_HEADER = "x-request-id";

export function resolveRequestId(request: Request): string {
  const incoming = request.headers.get(REQUEST_ID_HEADER);

  if (incoming !== null && incoming.length > 0 && incoming.length <= 128) {
    return incoming;
  }

  return newRequestId();
}

export function jsonOk<T>(data: T, requestId: string): NextResponse {
  return NextResponse.json(
    { data, requestId },
    {
      status: 200,
      headers: {
        [REQUEST_ID_HEADER]: requestId,
        "cache-control": "no-store",
      },
    },
  );
}

export function jsonError(error: unknown, requestId: string): NextResponse {
  const apiError = toApiError(error);

  if (apiError.status >= 500) {
    console.error(
      `[api] ${requestId} ${apiError.code}:`,
      error instanceof Error ? error.message : error,
    );
  }

  return NextResponse.json(
    {
      error: {
        code: apiError.code,
        message: apiError.message,
        ...(apiError.fields.length > 0 ? { fields: apiError.fields } : {}),
      },
      requestId,
    },
    {
      status: apiError.status,
      headers: {
        [REQUEST_ID_HEADER]: requestId,
        "cache-control": "no-store",
      },
    },
  );
}

export function withApiErrorHandling(
  handler: (request: Request, requestId: string) => Promise<NextResponse>,
): (request: Request) => Promise<NextResponse> {
  return async (request: Request) => {
    const requestId = resolveRequestId(request);

    try {
      return await handler(request, requestId);
    } catch (error) {
      return jsonError(error, requestId);
    }
  };
}

export function withApiErrorHandlingContext<TContext>(
  handler: (
    request: Request,
    requestId: string,
    context: TContext,
  ) => Promise<NextResponse>,
): (request: Request, context: TContext) => Promise<NextResponse> {
  return async (request: Request, context: TContext) => {
    const requestId = resolveRequestId(request);

    try {
      return await handler(request, requestId, context);
    } catch (error) {
      return jsonError(error, requestId);
    }
  };
}

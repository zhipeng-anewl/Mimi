import { API_BASE_URL, API_BASE_URL_CANDIDATES } from "../config/env";

const API_BASE_URL_STORAGE_KEY = "mimi_api_base_url";
const PROBE_TIMEOUT_MS = 2_500;
const DEV_REQUEST_TIMEOUT_MS = 15_000;
const PROD_REQUEST_TIMEOUT_MS = 15_000;

let activeBaseUrl: string | null = null;

export class ApiError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.name = "ApiError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

interface ApiEnvelope<T> {
  data?: T;
  error?: {
    code?: string;
    message?: string;
  };
}

export interface RequestOptions {
  path: string;
  method?: "GET" | "POST" | "PUT" | "DELETE";
  data?: unknown;
  token?: string | null;
  headers?: Record<string, string>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseEnvelope<T>(value: unknown): ApiEnvelope<T> {
  if (!isRecord(value)) {
    return {};
  }

  const error = isRecord(value.error)
    ? {
        code: typeof value.error.code === "string" ? value.error.code : undefined,
        message:
          typeof value.error.message === "string"
            ? value.error.message
            : undefined,
      }
    : undefined;

  return {
    data: value.data as T | undefined,
    error,
  };
}

function getCandidateBaseUrls(): string[] {
  const override = wx.getStorageSync<unknown>(API_BASE_URL_STORAGE_KEY);
  const candidates =
    typeof override === "string" && override.length > 0
      ? [override, ...API_BASE_URL_CANDIDATES]
      : [...API_BASE_URL_CANDIDATES];

  const unique = [...new Set(candidates)];

  return unique.length > 0 ? unique : [API_BASE_URL];
}

function probeBaseUrl(baseUrl: string): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    wx.request({
      url: `${baseUrl}/api/v1/health`,
      method: "GET",
      timeout: PROBE_TIMEOUT_MS,
      success: (response) => {
        resolve(response.statusCode >= 200 && response.statusCode < 300);
      },
      fail: () => resolve(false),
    });
  });
}

async function resolveBaseUrl(): Promise<string> {
  if (activeBaseUrl !== null) {
    return activeBaseUrl;
  }

  const candidates = getCandidateBaseUrls();
  const first = candidates[0] ?? API_BASE_URL;

  if (candidates.length === 1) {
    activeBaseUrl = first;
    return first;
  }

  // 并行探测：任一地址可达即返回，避免候选变多后串行等待。
  const winner = await new Promise<string | null>((resolve) => {
    let remaining = candidates.length;
    let settled = false;

    for (const candidate of candidates) {
      void probeBaseUrl(candidate).then((reachable) => {
        if (settled) {
          return;
        }

        if (reachable) {
          settled = true;
          resolve(candidate);
          return;
        }

        remaining -= 1;

        if (remaining === 0) {
          settled = true;
          resolve(null);
        }
      });
    }
  });

  // 全部不可达时仍使用首选地址，让请求层返回明确的网络错误。
  activeBaseUrl = winner ?? first;

  if (winner !== null) {
    console.log("[mimi-api] using base", winner);
  }

  return activeBaseUrl;
}

function requestOnce<T>(
  apiBaseUrl: string,
  options: RequestOptions,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const method = options.method ?? "GET";

    console.log("[mimi-api]", method, `${apiBaseUrl}${options.path}`);

    wx.request({
      url: `${apiBaseUrl}${options.path}`,
      method,
      data: options.data as WechatMiniprogram.RequestOption["data"],
      timeout: apiBaseUrl.startsWith("http://")
        ? DEV_REQUEST_TIMEOUT_MS
        : PROD_REQUEST_TIMEOUT_MS,
      header: {
        "content-type": "application/json",
        ...(options.headers ?? {}),
        ...(options.token === null || options.token === undefined
          ? {}
          : { authorization: `Bearer ${options.token}` }),
      },
      success: (response) => {
        const payload = parseEnvelope<T>(response.data);
        const successful =
          response.statusCode >= 200 && response.statusCode < 300;

        if (successful && payload.data !== undefined) {
          resolve(payload.data);
          return;
        }

        console.warn(
          "[mimi-api]",
          method,
          options.path,
          response.statusCode,
          payload.error?.code ?? "REQUEST_FAILED",
        );
        reject(
          new ApiError(
            response.statusCode,
            payload.error?.code ?? "REQUEST_FAILED",
            payload.error?.message ?? "请求失败，请稍后重试",
          ),
        );
      },
      fail: (error) => {
        const errMsg = error.errMsg.toLowerCase();
        const isTimeout =
          errMsg.includes("timeout") || errMsg.includes("timed_out");

        console.warn(
          "[mimi-api] request failed",
          method,
          options.path,
          error.errMsg,
        );
        reject(
          new ApiError(
            0,
            isTimeout ? "REQUEST_TIMEOUT" : "NETWORK_ERROR",
            isTimeout
              ? "请求超时，操作可能已生效，请刷新确认"
              : `网络异常，请确认后端 ${apiBaseUrl} 可访问`,
          ),
        );
      },
    });
  });
}

export async function request<T>(options: RequestOptions): Promise<T> {
  const baseUrl = await resolveBaseUrl();

  try {
    return await requestOnce<T>(baseUrl, options);
  } catch (error) {
    if (!(error instanceof ApiError) || error.statusCode !== 0) {
      throw error;
    }

    // 网络失败后清除缓存，下次请求重新探测可达地址。
    activeBaseUrl = null;

    const method = options.method ?? "GET";

    // 写操作可能已到达服务端，不自动重试，避免重复下单或重复接单。
    if (method !== "GET") {
      throw error;
    }

    const candidates = getCandidateBaseUrls().filter(
      (candidate) => candidate !== baseUrl,
    );

    for (const candidate of candidates) {
      try {
        const result = await requestOnce<T>(candidate, options);
        activeBaseUrl = candidate;
        console.log("[mimi-api] switched to", candidate);
        return result;
      } catch (retryError) {
        if (!(retryError instanceof ApiError) || retryError.statusCode !== 0) {
          throw retryError;
        }
      }
    }

    throw error;
  }
}

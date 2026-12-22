import { fetchBootstrap } from "./bootstrap";
import {
  ApiError,
  request,
} from "../utils/request";
import {
  clearSession,
  getValidSession,
  saveSession,
  type StoredUserSession,
} from "../utils/session";

interface LoginResponse {
  token: string;
  expiresAt: string;
  user: {
    id: string;
    displayName: string | null;
  };
  roles: string[];
  activeRole: string;
}

export interface MeResponse {
  expiresAt: string;
  user: {
    id: string;
    displayName: string | null;
  };
  roles: string[];
  activeRole: string;
}

function wxLoginCode(): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    wx.login({
      success: (result) => {
        if (typeof result.code === "string" && result.code.length > 0) {
          resolve(result.code);
          return;
        }

        console.warn("[mimi-auth] wx.login returned empty code", result);
        reject(
          new ApiError(
            0,
            "WX_LOGIN_FAILED",
            "微信登录失败：未获取到登录凭证。请确认开发者工具已登录微信账号后重试",
          ),
        );
      },
      fail: (error) => {
        console.warn("[mimi-auth] wx.login failed", error.errMsg);
        reject(
          new ApiError(
            0,
            "WX_LOGIN_FAILED",
            `微信登录失败：${error.errMsg}。请确认开发者工具已登录微信账号后重试`,
          ),
        );
      },
    });
  });
}

function toStoredSession(result: LoginResponse): StoredUserSession {
  return {
    token: result.token,
    expiresAt: result.expiresAt,
    user: result.user,
    roles: result.roles,
    activeRole: result.activeRole,
  };
}

export async function loginWithWechat(): Promise<StoredUserSession> {
  const bootstrap = await fetchBootstrap();
  const agreementVersion = bootstrap.agreementVersions.user;

  if (agreementVersion === undefined || agreementVersion.length === 0) {
    throw new ApiError(
      0,
      "AGREEMENT_NOT_CONFIGURED",
      "用户协议尚未配置，请联系平台",
    );
  }

  const code = await wxLoginCode();
  const result = await request<LoginResponse>({
    path: "/api/v1/auth/wechat",
    method: "POST",
    data: { code, agreementVersion },
  });
  const session = toStoredSession(result);

  saveSession(session);
  return session;
}

export async function refreshStoredSession(): Promise<StoredUserSession | null> {
  const current = getValidSession();

  if (current === null) {
    return null;
  }

  try {
    const result = await request<LoginResponse>({
      path: "/api/v1/auth/refresh",
      method: "POST",
      token: current.token,
    });
    const session = toStoredSession(result);

    saveSession(session);
    return session;
  } catch {
    clearSession();
    return null;
  }
}

export function fetchMe(token: string): Promise<MeResponse> {
  return request<MeResponse>({ path: "/api/v1/me", token });
}

export function switchActiveRole(
  token: string,
  role: string,
): Promise<MeResponse> {
  return request<MeResponse>({
    path: "/api/v1/me/active-role",
    method: "POST",
    data: { role },
    token,
  });
}

function applyMeToSession(
  session: StoredUserSession,
  me: MeResponse,
): StoredUserSession {
  const updated: StoredUserSession = {
    ...session,
    user: me.user,
    roles: me.roles,
    activeRole: me.activeRole,
    expiresAt: me.expiresAt,
  };

  saveSession(updated);
  return updated;
}

export async function ensureSessionRole(
  role: string,
): Promise<StoredUserSession | null> {
  let session = getValidSession();

  if (session === null) {
    return null;
  }

  try {
    let me = await fetchMe(session.token);
    session = applyMeToSession(session, me);

    if (!me.roles.includes(role)) {
      return null;
    }

    if (me.activeRole !== role) {
      me = await switchActiveRole(session.token, role);
      session = applyMeToSession(session, me);
    }

    return session;
  } catch (error) {
    if (error instanceof ApiError && error.statusCode === 401) {
      clearSession();
      return null;
    }

    throw error;
  }
}

export async function logout(): Promise<void> {
  const session = getValidSession();

  if (session !== null) {
    try {
      await request<{ loggedOut: boolean }>({
        path: "/api/v1/auth/logout",
        method: "POST",
        token: session.token,
      });
    } catch {
      // 本地会话仍然要清理，避免用户被困在失效登录态。
    }
  }

  clearSession();
}

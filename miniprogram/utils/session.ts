const SESSION_STORAGE_KEY = "mimi_user_session";

export interface StoredUser {
  id: string;
  displayName: string | null;
}

export interface StoredUserSession {
  token: string;
  expiresAt: string;
  user: StoredUser;
  roles: string[];
  activeRole: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStoredUserSession(value: unknown): value is StoredUserSession {
  if (!isRecord(value) || !isRecord(value.user)) {
    return false;
  }

  return (
    typeof value.token === "string" &&
    typeof value.expiresAt === "string" &&
    typeof value.user.id === "string" &&
    (typeof value.user.displayName === "string" ||
      value.user.displayName === null) &&
    Array.isArray(value.roles) &&
    value.roles.every((role) => typeof role === "string") &&
    typeof value.activeRole === "string"
  );
}

export function saveSession(session: StoredUserSession): void {
  wx.setStorageSync(SESSION_STORAGE_KEY, session);
}

export function getStoredSession(): StoredUserSession | null {
  const value = wx.getStorageSync<unknown>(SESSION_STORAGE_KEY);

  return isStoredUserSession(value) ? value : null;
}

export function clearSession(): void {
  wx.removeStorageSync(SESSION_STORAGE_KEY);
}

export function getValidSession(): StoredUserSession | null {
  const session = getStoredSession();

  if (session === null) {
    return null;
  }

  const expiresAt = Date.parse(session.expiresAt);

  if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
    clearSession();
    return null;
  }

  return session;
}

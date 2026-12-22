import type { AdminRole, AdminStatus } from "@/lib/db/schema/enums";

export interface AdminAccount {
  readonly id: string;
  readonly userId: string;
  readonly username: string;
  readonly passwordHash: string;
  readonly totpSecretCiphertext: string | null;
  readonly totpSecretIv: string | null;
  readonly totpKeyVersion: number;
  readonly totpEnabled: boolean;
  readonly lastTotpStep: number | null;
  readonly adminRole: AdminRole;
  readonly failedAttempts: number;
  readonly lockedUntil: Date | null;
  readonly status: AdminStatus;
  readonly mustChangePassword: boolean;
}

export interface AdminSessionRecord {
  readonly id: string;
  readonly userId: string;
  readonly tokenHash: string;
  readonly csrfTokenHash: string | null;
  readonly mfaVerifiedAt: Date | null;
  readonly lastReauthAt: Date | null;
  readonly expiresAt: Date;
  readonly revokedAt: Date | null;
  readonly admin: AdminAccount;
}

export interface AdminSessionView {
  readonly id: string;
  readonly userId: string;
  readonly expiresAt: Date;
  readonly lastReauthAt: Date | null;
  readonly csrfTokenHash: string | null;
  readonly admin: AdminAccount;
}

export interface AdminLoginResult {
  readonly token: string;
  readonly csrfToken: string;
  readonly expiresAt: Date;
  readonly admin: AdminAccount;
}

export interface AdminAuthRepository {
  findAdminByUsername(username: string): Promise<AdminAccount | null>;
  findSessionByTokenHash(tokenHash: string): Promise<AdminSessionRecord | null>;
  completeLogin(input: {
    session: {
      id: string;
      userId: string;
      tokenHash: string;
      activeRole: "admin";
      client: "admin_web";
      csrfTokenHash: string;
      mfaVerifiedAt: Date;
      lastReauthAt: Date;
      expiresAt: Date;
    };
    adminId: string;
    lastTotpStep: number;
    loggedInAt: Date;
  }): Promise<void>;
  recordLoginFailure(input: {
    adminId: string;
    failedAttempts: number;
    lockedUntil: Date | null;
  }): Promise<void>;
  touchSession(sessionId: string, at: Date): Promise<void>;
  revokeSession(sessionId: string, at: Date, reason: string): Promise<void>;
  updateSessionCsrf(sessionId: string, csrfTokenHash: string): Promise<void>;
  updateSessionReauth(sessionId: string, at: Date): Promise<void>;
  updateAdminTotpStep(adminId: string, lastTotpStep: number): Promise<void>;
  updateAdminPassword(input: {
    adminId: string;
    passwordHash: string;
    changedAt: Date;
  }): Promise<void>;
  revokeOtherSessions(input: {
    userId: string;
    currentSessionId: string;
    at: Date;
    reason: string;
  }): Promise<void>;
}

import type {
  SessionClient,
  UserRole,
  UserStatus,
} from "@/lib/db/schema/enums";

export interface UserAccount {
  readonly id: string;
  readonly displayName: string | null;
  readonly status: UserStatus;
}

export interface UserSessionRecord {
  readonly id: string;
  readonly userId: string;
  readonly tokenHash: string;
  readonly activeRole: UserRole;
  readonly client: SessionClient;
  readonly expiresAt: Date;
  readonly revokedAt: Date | null;
  readonly user: UserAccount;
}

export interface UserSessionView {
  readonly id: string;
  readonly userId: string;
  readonly activeRole: UserRole;
  readonly expiresAt: Date;
  readonly user: UserAccount;
  readonly roles: readonly UserRole[];
}

export interface WechatProfile {
  readonly appId: string;
  readonly openid: string;
  readonly unionid?: string;
}

export interface WechatCodeExchange {
  exchangeCode(code: string): Promise<WechatProfile>;
}

export interface UserLoginResult {
  readonly token: string;
  readonly expiresAt: Date;
  readonly user: UserAccount;
  readonly roles: readonly UserRole[];
  readonly activeRole: UserRole;
}

export interface UserAuthRepository {
  findOpenidByUserId(userId: string): Promise<string | null>;
  findOrCreateWechatUser(input: {
    appId: string;
    openid: string;
    unionid?: string;
  }): Promise<{ user: UserAccount; isNew: boolean }>;
  listActiveRoles(userId: string): Promise<readonly UserRole[]>;
  isAgreementPublished(
    agreementType: "user" | "privacy",
    version: string,
  ): Promise<boolean>;
  recordAgreements(input: {
    userId: string;
    version: string;
    ipHash: string | null;
  }): Promise<void>;
  createSession(input: {
    id: string;
    userId: string;
    tokenHash: string;
    activeRole: UserRole;
    client: "mini_program";
    expiresAt: Date;
  }): Promise<void>;
  findSessionByTokenHash(tokenHash: string): Promise<UserSessionRecord | null>;
  touchSession(sessionId: string, at: Date): Promise<void>;
  revokeSession(
    sessionId: string,
    at: Date,
    reason: string,
  ): Promise<void>;
  rotateSession(input: {
    oldSessionId: string;
    newSession: {
      id: string;
      userId: string;
      tokenHash: string;
      activeRole: UserRole;
      client: "mini_program";
      expiresAt: Date;
    };
    at: Date;
  }): Promise<void>;
  updateSessionRole(sessionId: string, activeRole: UserRole): Promise<void>;
}

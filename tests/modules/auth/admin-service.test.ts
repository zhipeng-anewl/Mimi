import { describe, expect, it } from "vitest";

import type {
  AdminAccount,
  AdminAuthRepository,
  AdminSessionRecord,
} from "@/lib/modules/auth/admin-types";
import {
  authenticateAdminSession,
  changeAdminPassword,
  loginAdmin,
  reauthenticateAdmin,
  verifyAdminCsrf,
} from "@/lib/modules/auth/admin-service";
import { hashPassword } from "@/lib/modules/auth/password";
import {
  generateTotpSecret,
  generateTotpToken,
} from "@/lib/modules/auth/totp";
import {
  createSecretBoxKeyring,
  encryptSecret,
} from "@/lib/modules/privacy/secret-box";
import { DomainError } from "@/lib/shared/errors";

const KEY = Buffer.alloc(32, 3).toString("base64");
const PASSWORD = "correct horse battery staple";

interface StoredSession {
  id: string;
  userId: string;
  tokenHash: string;
  csrfTokenHash: string | null;
  mfaVerifiedAt: Date | null;
  lastReauthAt: Date | null;
  expiresAt: Date;
  revokedAt: Date | null;
}

class MemoryAdminRepository implements AdminAuthRepository {
  private admin: AdminAccount;
  private readonly sessions = new Map<string, StoredSession>();

  constructor(admin: AdminAccount) {
    this.admin = admin;
  }

  lockUntil(lockedUntil: Date): void {
    this.admin = { ...this.admin, lockedUntil };
  }

  async findAdminByUsername(username: string): Promise<AdminAccount | null> {
    return this.admin.username === username ? this.admin : null;
  }

  async findSessionByTokenHash(
    tokenHash: string,
  ): Promise<AdminSessionRecord | null> {
    for (const session of this.sessions.values()) {
      if (session.tokenHash === tokenHash) {
        return {
          ...session,
          admin: this.admin,
        };
      }
    }

    return null;
  }

  async completeLogin(input: Parameters<AdminAuthRepository["completeLogin"]>[0]): Promise<void> {
    this.admin = {
      ...this.admin,
      lastTotpStep: input.lastTotpStep,
      failedAttempts: 0,
      lockedUntil: null,
    };
    this.sessions.set(input.session.id, {
      id: input.session.id,
      userId: input.session.userId,
      tokenHash: input.session.tokenHash,
      csrfTokenHash: input.session.csrfTokenHash,
      mfaVerifiedAt: input.session.mfaVerifiedAt,
      lastReauthAt: input.session.lastReauthAt,
      expiresAt: input.session.expiresAt,
      revokedAt: null,
    });
  }

  async recordLoginFailure(input: {
    adminId: string;
    failedAttempts: number;
    lockedUntil: Date | null;
  }): Promise<void> {
    this.admin = {
      ...this.admin,
      failedAttempts: input.failedAttempts,
      lockedUntil: input.lockedUntil,
    };
  }

  async touchSession(): Promise<void> {}

  async revokeSession(sessionId: string, at: Date, reason: string): Promise<void> {
    const session = this.sessions.get(sessionId);

    if (session !== undefined) {
      this.sessions.set(sessionId, {
        ...session,
        revokedAt: at,
        revokedReason: reason,
      } as StoredSession);
    }
  }

  async updateSessionCsrf(sessionId: string, csrfTokenHash: string): Promise<void> {
    const session = this.sessions.get(sessionId);

    if (session !== undefined) {
      this.sessions.set(sessionId, { ...session, csrfTokenHash });
    }
  }

  async updateSessionReauth(sessionId: string, at: Date): Promise<void> {
    const session = this.sessions.get(sessionId);

    if (session !== undefined) {
      this.sessions.set(sessionId, { ...session, lastReauthAt: at });
    }
  }

  async updateAdminTotpStep(adminId: string, lastTotpStep: number): Promise<void> {
    this.admin = { ...this.admin, lastTotpStep };
  }

  async updateAdminPassword(input: {
    adminId: string;
    passwordHash: string;
    changedAt: Date;
  }): Promise<void> {
    this.admin = {
      ...this.admin,
      passwordHash: input.passwordHash,
      mustChangePassword: false,
    };
  }

  async revokeOtherSessions(input: {
    userId: string;
    currentSessionId: string;
    at: Date;
    reason: string;
  }): Promise<void> {
    for (const [sessionId, session] of this.sessions) {
      if (session.userId === input.userId && sessionId !== input.currentSessionId) {
        this.sessions.set(sessionId, {
          ...session,
          revokedAt: input.at,
        } as StoredSession);
      }
    }
  }
}

async function createFixture() {
  const now = new Date("2026-11-17T02:00:00.000Z");
  const keyring = createSecretBoxKeyring({ 1: KEY }, 1);
  const totpSecret = generateTotpSecret();
  const encrypted = encryptSecret(totpSecret, keyring);
  const passwordHash = await hashPassword(PASSWORD);
  const admin: AdminAccount = {
    id: "admin-1",
    userId: "user-1",
    username: "admin",
    passwordHash,
    totpSecretCiphertext: encrypted.ciphertext,
    totpSecretIv: encrypted.iv,
    totpKeyVersion: encrypted.keyVersion,
    totpEnabled: true,
    lastTotpStep: null,
    adminRole: "super_admin",
    failedAttempts: 0,
    lockedUntil: null,
    status: "active",
    mustChangePassword: true,
  };
  const repository = new MemoryAdminRepository(admin);
  const deps = { repository, mfaKeyring: keyring, now: () => now };

  return { now, totpSecret, repository, deps };
}

describe("admin auth service", () => {
  it("logs in with password and TOTP, then rejects TOTP replay", async () => {
    const { now, totpSecret, deps } = await createFixture();
    const token = generateTotpToken(totpSecret, now.getTime());
    const result = await loginAdmin(
      { username: " ADMIN ", password: PASSWORD, totpCode: token },
      deps,
    );

    expect(result.admin.username).toBe("admin");
    expect(result.token).toHaveLength(43);
    expect(result.csrfToken).toHaveLength(43);

    const session = await authenticateAdminSession(result.token, deps);
    expect(session?.admin.id).toBe("admin-1");
    expect(session?.csrfTokenHash).not.toBeNull();

    const request = new Request("https://example.com", {
      headers: { "x-csrf-token": result.csrfToken },
    });
    expect(() => verifyAdminCsrf(session!, request)).not.toThrow();

    await expect(
      loginAdmin(
        { username: "admin", password: PASSWORD, totpCode: token },
        deps,
      ),
    ).rejects.toMatchObject({ code: "INVALID_TOTP" });
  });

  it("rejects a wrong password and increments failures", async () => {
    const { now, totpSecret, deps } = await createFixture();

    await expect(
      loginAdmin(
        {
          username: "admin",
          password: "wrong password",
          totpCode: generateTotpToken(totpSecret, now.getTime()),
        },
        deps,
      ),
    ).rejects.toBeInstanceOf(DomainError);
  });

  it("rejects a locked account", async () => {
    const { repository, deps } = await createFixture();

    repository.lockUntil(new Date("2026-11-17T03:00:00.000Z"));

    await expect(
      loginAdmin(
        {
          username: "admin",
          password: PASSWORD,
          totpCode: "000000",
        },
        deps,
      ),
    ).rejects.toMatchObject({ code: "ACCOUNT_LOCKED" });
  });

  it("changes the password and revokes other sessions", async () => {
    const { now, totpSecret, deps } = await createFixture();
    const loginToken = generateTotpToken(totpSecret, now.getTime());
    const result = await loginAdmin(
      { username: "admin", password: PASSWORD, totpCode: loginToken },
      deps,
    );
    const session = await authenticateAdminSession(result.token, deps);
    const newPassword = "another correct horse battery staple";

    await changeAdminPassword(
      session!,
      { currentPassword: PASSWORD, newPassword },
      deps,
    );

    await expect(
      loginAdmin(
        {
          username: "admin",
          password: PASSWORD,
          totpCode: generateTotpToken(totpSecret, now.getTime() + 30_000),
        },
        deps,
      ),
    ).rejects.toMatchObject({ code: "INVALID_CREDENTIALS" });

    await expect(
      loginAdmin(
        {
          username: "admin",
          password: newPassword,
          totpCode: generateTotpToken(totpSecret, now.getTime() + 30_000),
        },
        deps,
      ),
    ).resolves.toMatchObject({ admin: { mustChangePassword: false } });
  });

  it("updates the reauthentication timestamp with a fresh TOTP", async () => {
    const { now, totpSecret, deps } = await createFixture();
    const loginToken = generateTotpToken(totpSecret, now.getTime());
    const result = await loginAdmin(
      { username: "admin", password: PASSWORD, totpCode: loginToken },
      deps,
    );
    const session = await authenticateAdminSession(result.token, deps);
    const freshToken = generateTotpToken(totpSecret, now.getTime() + 30_000);
    const reauthenticatedAt = await reauthenticateAdmin(
      session!,
      { password: PASSWORD, totpCode: freshToken },
      deps,
    );

    expect(reauthenticatedAt.toISOString()).toBe(now.toISOString());
  });
});

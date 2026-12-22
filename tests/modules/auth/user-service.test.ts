import { describe, expect, it } from "vitest";

import type {
  UserAccount,
  UserAuthRepository,
  UserSessionRecord,
  WechatCodeExchange,
} from "@/lib/modules/auth/user-types";
import {
  authenticateUserSession,
  loginWithWechat,
  logoutUserSession,
  refreshUserSession,
  switchUserActiveRole,
} from "@/lib/modules/auth/user-service";
import { DomainError } from "@/lib/shared/errors";

interface StoredSession {
  id: string;
  userId: string;
  tokenHash: string;
  activeRole: UserSessionRecord["activeRole"];
  client: UserSessionRecord["client"];
  expiresAt: Date;
  revokedAt: Date | null;
}

class MemoryUserRepository implements UserAuthRepository {
  private readonly users = new Map<string, UserAccount>();
  private readonly identities = new Map<string, string>();
  private readonly roles = new Map<string, Set<UserSessionRecord["activeRole"]>>();
  private readonly sessions = new Map<string, StoredSession>();
  private readonly agreements = new Set<string>();

  setAgreement(version: string): void {
    this.agreements.add(version);
  }

  disableUser(userId: string): void {
    const user = this.users.get(userId);

    if (user !== undefined) {
      this.users.set(userId, { ...user, status: "disabled" });
    }
  }

  async findOpenidByUserId(userId: string): Promise<string | null> {
    for (const [key, id] of this.identities) {
      if (id === userId) {
        return key.split(":")[1] ?? null;
      }
    }

    return null;
  }

  async findOrCreateWechatUser(input: {
    appId: string;
    openid: string;
  }): Promise<{ user: UserAccount; isNew: boolean }> {
    const key = `${input.appId}:${input.openid}`;
    const existingId = this.identities.get(key);

    if (existingId !== undefined) {
      const existing = this.users.get(existingId);

      if (existing !== undefined) {
        return { user: existing, isNew: false };
      }
    }

    const user: UserAccount = {
      id: `user-${this.users.size + 1}`,
      displayName: null,
      status: "active",
    };
    this.users.set(user.id, user);
    this.identities.set(key, user.id);
    this.roles.set(user.id, new Set(["customer"]));

    return { user, isNew: true };
  }

  async listActiveRoles(userId: string) {
    return [...(this.roles.get(userId) ?? new Set())];
  }

  async isAgreementPublished(
    agreementType: "user" | "privacy",
    version: string,
  ): Promise<boolean> {
    return (
      this.agreements.has(version) &&
      (agreementType === "user" || agreementType === "privacy")
    );
  }

  async recordAgreements(input: { userId: string; version: string }): Promise<void> {
    this.agreements.add(input.version);
  }

  async createSession(input: Parameters<UserAuthRepository["createSession"]>[0]): Promise<void> {
    this.sessions.set(input.tokenHash, {
      id: input.id,
      userId: input.userId,
      tokenHash: input.tokenHash,
      activeRole: input.activeRole,
      client: input.client,
      expiresAt: input.expiresAt,
      revokedAt: null,
    });
  }

  async findSessionByTokenHash(tokenHash: string): Promise<UserSessionRecord | null> {
    const session = this.sessions.get(tokenHash);

    if (session === undefined) {
      return null;
    }

    const user = this.users.get(session.userId);

    if (user === undefined) {
      return null;
    }

    return { ...session, user };
  }

  async touchSession(): Promise<void> {}

  async revokeSession(sessionId: string, at: Date, reason: string): Promise<void> {
    for (const [tokenHash, session] of this.sessions) {
      if (session.id === sessionId) {
        this.sessions.set(tokenHash, {
          ...session,
          revokedAt: at,
        });
      }
    }
  }

  async rotateSession(input: Parameters<UserAuthRepository["rotateSession"]>[0]): Promise<void> {
    const oldSession = [...this.sessions.values()].find(
      (session) => session.id === input.oldSessionId,
    );

    if (oldSession !== undefined) {
      this.sessions.set(oldSession.tokenHash, {
        ...oldSession,
        revokedAt: input.at,
      });
    }

    this.sessions.set(input.newSession.tokenHash, {
      ...input.newSession,
      revokedAt: null,
    });
  }

  async updateSessionRole(
    sessionId: string,
    activeRole: UserSessionRecord["activeRole"],
  ): Promise<void> {
    for (const [tokenHash, session] of this.sessions) {
      if (session.id === sessionId) {
        this.sessions.set(tokenHash, { ...session, activeRole });
      }
    }
  }
}

function createFixture() {
  const repository = new MemoryUserRepository();
  repository.setAgreement("2026-11-17");
  const exchange: WechatCodeExchange = {
    async exchangeCode() {
      return { appId: "wx-test", openid: "openid-1" };
    },
  };
  const now = new Date("2026-11-17T02:00:00.000Z");

  return {
    repository,
    exchange,
    deps: { repository, exchange, now: () => now },
  };
}

describe("WeChat user auth service", () => {
  it("creates a user, records agreements and authenticates the session", async () => {
    const { deps } = createFixture();
    const result = await loginWithWechat(
      {
        code: "code-1",
        agreementVersion: "2026-11-17",
        ipHash: "ip-hash",
      },
      deps,
    );

    expect(result.activeRole).toBe("customer");
    expect(result.roles).toEqual(["customer"]);
    expect(result.token).toHaveLength(43);

    const session = await authenticateUserSession(result.token, deps);
    expect(session?.user.id).toBe(result.user.id);
    expect(session?.activeRole).toBe("customer");
  });

  it("rejects a stale agreement version", async () => {
    const { deps } = createFixture();

    await expect(
      loginWithWechat(
        {
          code: "code-1",
          agreementVersion: "2025-01-01",
          ipHash: null,
        },
        deps,
      ),
    ).rejects.toMatchObject({ code: "AGREEMENT_VERSION_INVALID" });
  });

  it("rotates the session on refresh and invalidates the old token", async () => {
    const { deps } = createFixture();
    const login = await loginWithWechat(
      {
        code: "code-1",
        agreementVersion: "2026-11-17",
        ipHash: null,
      },
      deps,
    );
    const refreshed = await refreshUserSession(login.token, deps);

    expect(refreshed?.token).not.toBe(login.token);
    await expect(authenticateUserSession(login.token, deps)).resolves.toBeNull();
    await expect(authenticateUserSession(refreshed!.token, deps)).resolves.not.toBeNull();
  });

  it("revokes the session on logout", async () => {
    const { deps } = createFixture();
    const login = await loginWithWechat(
      {
        code: "code-1",
        agreementVersion: "2026-11-17",
        ipHash: null,
      },
      deps,
    );

    await logoutUserSession(login.token, deps);

    await expect(authenticateUserSession(login.token, deps)).resolves.toBeNull();
  });

  it("rejects switching to a role the user does not have", async () => {
    const { deps } = createFixture();
    const login = await loginWithWechat(
      {
        code: "code-1",
        agreementVersion: "2026-11-17",
        ipHash: null,
      },
      deps,
    );
    const session = await authenticateUserSession(login.token, deps);

    await expect(
      switchUserActiveRole(session!, "courier", deps),
    ).rejects.toBeInstanceOf(DomainError);
  });

  it("rejects a disabled user", async () => {
    const { repository, deps } = createFixture();
    const login = await loginWithWechat(
      {
        code: "code-1",
        agreementVersion: "2026-11-17",
        ipHash: null,
      },
      deps,
    );
    repository.disableUser(login.user.id);

    await expect(authenticateUserSession(login.token, deps)).resolves.toBeNull();
  });
});

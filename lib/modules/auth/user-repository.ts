import { and, eq } from "drizzle-orm";

import { getDb } from "@/lib/db/client";
import {
  agreementVersions,
  userAgreements,
  userRoles,
  userSessions,
  users,
  wechatIdentities,
  type SessionClient,
  type UserRole,
  type UserStatus,
} from "@/lib/db/schema";
import { newId } from "@/lib/shared/id";

import type {
  UserAccount,
  UserAuthRepository,
  UserSessionRecord,
} from "./user-types";

type UserRow = typeof users.$inferSelect;

function mapUser(row: UserRow): UserAccount {
  return {
    id: row.id,
    displayName: row.displayName,
    status: row.status as UserStatus,
  };
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "23505"
  );
}

export function createDrizzleUserAuthRepository(): UserAuthRepository {
  return {
    async findOpenidByUserId(userId) {
      const rows = await getDb()
        .select({ openid: wechatIdentities.openid })
        .from(wechatIdentities)
        .where(eq(wechatIdentities.userId, userId))
        .limit(1);

      return rows[0]?.openid ?? null;
    },

    async findOrCreateWechatUser(input) {
      const db = getDb();

      const existing = await db
        .select({ user: users })
        .from(wechatIdentities)
        .innerJoin(users, eq(wechatIdentities.userId, users.id))
        .where(
          and(
            eq(wechatIdentities.appId, input.appId),
            eq(wechatIdentities.openid, input.openid),
          ),
        )
        .limit(1);

      const existingRow = existing[0];

      if (existingRow !== undefined) {
        return { user: mapUser(existingRow.user), isNew: false };
      }

      try {
        const userId = newId();

        await db.transaction(async (tx) => {
          await tx.insert(users).values({ id: userId });
          await tx.insert(wechatIdentities).values({
            userId,
            appId: input.appId,
            openid: input.openid,
            unionid: input.unionid ?? null,
          });
          await tx.insert(userRoles).values({
            userId,
            role: "customer",
            status: "active",
            approvedAt: new Date(),
          });
        });

        return {
          user: { id: userId, displayName: null, status: "active" },
          isNew: true,
        };
      } catch (error) {
        if (!isUniqueViolation(error)) {
          throw error;
        }

        const retry = await db
          .select({ user: users })
          .from(wechatIdentities)
          .innerJoin(users, eq(wechatIdentities.userId, users.id))
          .where(
            and(
              eq(wechatIdentities.appId, input.appId),
              eq(wechatIdentities.openid, input.openid),
            ),
          )
          .limit(1);
        const row = retry[0];

        if (row === undefined) {
          throw error;
        }

        return { user: mapUser(row.user), isNew: false };
      }
    },

    async listActiveRoles(userId) {
      const rows = await getDb()
        .select({ role: userRoles.role })
        .from(userRoles)
        .where(
          and(
            eq(userRoles.userId, userId),
            eq(userRoles.status, "active"),
          ),
        );

      return rows.map((row) => row.role as UserRole);
    },

    async isAgreementPublished(agreementType, version) {
      const rows = await getDb()
        .select({ id: agreementVersions.id })
        .from(agreementVersions)
        .where(
          and(
            eq(agreementVersions.agreementType, agreementType),
            eq(agreementVersions.version, version),
            eq(agreementVersions.status, "published"),
          ),
        )
        .limit(1);

      return rows.length > 0;
    },

    async recordAgreements(input) {
      const now = new Date();

      await getDb()
        .insert(userAgreements)
        .values([
          {
            userId: input.userId,
            agreementType: "user",
            version: input.version,
            agreedAt: now,
            ipHash: input.ipHash,
          },
          {
            userId: input.userId,
            agreementType: "privacy",
            version: input.version,
            agreedAt: now,
            ipHash: input.ipHash,
          },
        ])
        .onConflictDoNothing();
    },

    async createSession(input) {
      await getDb().insert(userSessions).values({
        id: input.id,
        userId: input.userId,
        tokenHash: input.tokenHash,
        activeRole: input.activeRole,
        client: input.client,
        lastSeenAt: new Date(),
        expiresAt: input.expiresAt,
      });
    },

    async findSessionByTokenHash(tokenHash) {
      const rows = await getDb()
        .select({
          session: userSessions,
          user: users,
        })
        .from(userSessions)
        .innerJoin(users, eq(userSessions.userId, users.id))
        .where(eq(userSessions.tokenHash, tokenHash))
        .limit(1);

      const row = rows[0];

      if (row === undefined) {
        return null;
      }

      const session: UserSessionRecord = {
        id: row.session.id,
        userId: row.session.userId,
        tokenHash: row.session.tokenHash,
        activeRole: row.session.activeRole as UserRole,
        client: row.session.client as SessionClient,
        expiresAt: row.session.expiresAt,
        revokedAt: row.session.revokedAt,
        user: mapUser(row.user),
      };

      return session;
    },

    async touchSession(sessionId, at) {
      await getDb()
        .update(userSessions)
        .set({ lastSeenAt: at })
        .where(eq(userSessions.id, sessionId));
    },

    async revokeSession(sessionId, at, reason) {
      await getDb()
        .update(userSessions)
        .set({ revokedAt: at, revokedReason: reason })
        .where(eq(userSessions.id, sessionId));
    },

    async rotateSession(input) {
      await getDb().transaction(async (tx) => {
        await tx.insert(userSessions).values({
          id: input.newSession.id,
          userId: input.newSession.userId,
          tokenHash: input.newSession.tokenHash,
          activeRole: input.newSession.activeRole,
          client: input.newSession.client,
          lastSeenAt: input.at,
          expiresAt: input.newSession.expiresAt,
        });
        await tx
          .update(userSessions)
          .set({ revokedAt: input.at, revokedReason: "refresh" })
          .where(eq(userSessions.id, input.oldSessionId));
      });
    },

    async updateSessionRole(sessionId, activeRole) {
      await getDb()
        .update(userSessions)
        .set({ activeRole })
        .where(eq(userSessions.id, sessionId));
    },
  };
}

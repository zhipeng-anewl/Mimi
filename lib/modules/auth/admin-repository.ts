import { and, eq, isNull, ne } from "drizzle-orm";

import { getDb } from "@/lib/db/client";
import {
  adminCredentials,
  userSessions,
  type AdminRole,
  type AdminStatus,
} from "@/lib/db/schema";

import type {
  AdminAccount,
  AdminAuthRepository,
  AdminSessionRecord,
} from "./admin-types";

type AdminRow = typeof adminCredentials.$inferSelect;

function mapAdmin(row: AdminRow): AdminAccount {
  return {
    id: row.id,
    userId: row.userId,
    username: row.username,
    passwordHash: row.passwordHash,
    totpSecretCiphertext: row.totpSecretCiphertext,
    totpSecretIv: row.totpSecretIv,
    totpKeyVersion: row.totpKeyVersion,
    totpEnabled: row.totpEnabled,
    lastTotpStep: row.lastTotpStep,
    adminRole: row.adminRole as AdminRole,
    failedAttempts: row.failedAttempts,
    lockedUntil: row.lockedUntil,
    status: row.status as AdminStatus,
    mustChangePassword: row.mustChangePassword,
  };
}

export function createDrizzleAdminAuthRepository(): AdminAuthRepository {
  return {
    async findAdminByUsername(username) {
      const rows = await getDb()
        .select()
        .from(adminCredentials)
        .where(eq(adminCredentials.username, username))
        .limit(1);

      const row = rows[0];
      return row === undefined ? null : mapAdmin(row);
    },

    async findSessionByTokenHash(tokenHash) {
      const rows = await getDb()
        .select({
          session: userSessions,
          admin: adminCredentials,
        })
        .from(userSessions)
        .innerJoin(
          adminCredentials,
          eq(userSessions.userId, adminCredentials.userId),
        )
        .where(eq(userSessions.tokenHash, tokenHash))
        .limit(1);

      const row = rows[0];

      if (row === undefined) {
        return null;
      }

      const session: AdminSessionRecord = {
        id: row.session.id,
        userId: row.session.userId,
        tokenHash: row.session.tokenHash,
        csrfTokenHash: row.session.csrfTokenHash,
        mfaVerifiedAt: row.session.mfaVerifiedAt,
        lastReauthAt: row.session.lastReauthAt,
        expiresAt: row.session.expiresAt,
        revokedAt: row.session.revokedAt,
        admin: mapAdmin(row.admin),
      };

      return session;
    },

    async completeLogin(input) {
      await getDb().transaction(async (tx) => {
        const updated = await tx
          .update(adminCredentials)
          .set({
            lastTotpStep: input.lastTotpStep,
            failedAttempts: 0,
            lockedUntil: null,
            lastLoginAt: input.loggedInAt,
            updatedAt: input.loggedInAt,
          })
          .where(eq(adminCredentials.id, input.adminId))
          .returning({ id: adminCredentials.id });

        if (updated.length === 0) {
          throw new Error("管理员记录不存在");
        }

        await tx.insert(userSessions).values({
          id: input.session.id,
          userId: input.session.userId,
          tokenHash: input.session.tokenHash,
          activeRole: input.session.activeRole,
          client: input.session.client,
          csrfTokenHash: input.session.csrfTokenHash,
          mfaVerifiedAt: input.session.mfaVerifiedAt,
          lastReauthAt: input.session.lastReauthAt,
          lastSeenAt: input.session.lastReauthAt,
          expiresAt: input.session.expiresAt,
        });
      });
    },

    async recordLoginFailure(input) {
      await getDb()
        .update(adminCredentials)
        .set({
          failedAttempts: input.failedAttempts,
          lockedUntil: input.lockedUntil,
          updatedAt: new Date(),
        })
        .where(eq(adminCredentials.id, input.adminId));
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

    async updateSessionCsrf(sessionId, csrfTokenHash) {
      await getDb()
        .update(userSessions)
        .set({ csrfTokenHash })
        .where(eq(userSessions.id, sessionId));
    },

    async updateSessionReauth(sessionId, at) {
      await getDb()
        .update(userSessions)
        .set({ lastReauthAt: at })
        .where(eq(userSessions.id, sessionId));
    },

    async updateAdminTotpStep(adminId, lastTotpStep) {
      await getDb()
        .update(adminCredentials)
        .set({ lastTotpStep, updatedAt: new Date() })
        .where(eq(adminCredentials.id, adminId));
    },

    async updateAdminPassword(input) {
      await getDb()
        .update(adminCredentials)
        .set({
          passwordHash: input.passwordHash,
          passwordChangedAt: input.changedAt,
          mustChangePassword: false,
          updatedAt: input.changedAt,
        })
        .where(eq(adminCredentials.id, input.adminId));
    },

    async revokeOtherSessions(input) {
      await getDb()
        .update(userSessions)
        .set({ revokedAt: input.at, revokedReason: input.reason })
        .where(
          and(
            eq(userSessions.userId, input.userId),
            ne(userSessions.id, input.currentSessionId),
            isNull(userSessions.revokedAt),
          ),
        );
    },
  };
}

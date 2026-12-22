import { eq } from "drizzle-orm";
import { z } from "zod";

import { closeDb, getDb } from "../lib/db/client";
import {
  ADMIN_ROLES,
  adminCredentials,
  userRoles,
  users,
} from "../lib/db/schema";
import { assertPasswordPolicy, hashPassword } from "../lib/modules/auth/password";
import { buildTotpUri, generateTotpSecret } from "../lib/modules/auth/totp";
import {
  encryptSecret,
  loadAdminMfaKeyring,
} from "../lib/modules/privacy/secret-box";
import { newId } from "../lib/shared/id";

const roleSchema = z.enum(ADMIN_ROLES);

async function main(): Promise<void> {
  const username = (
    process.env.ADMIN_BOOTSTRAP_USERNAME ??
    process.argv[2] ??
    ""
  )
    .trim()
    .toLowerCase();
  const password = process.env.ADMIN_BOOTSTRAP_PASSWORD ?? "";
  const role = roleSchema.parse(
    process.env.ADMIN_BOOTSTRAP_ROLE ?? "super_admin",
  );

  if (username.length === 0 || password.length === 0) {
    throw new Error(
      "请设置 ADMIN_BOOTSTRAP_USERNAME 和 ADMIN_BOOTSTRAP_PASSWORD 环境变量",
    );
  }

  assertPasswordPolicy(password);

  const db = getDb();
  const existing = await db
    .select({ id: adminCredentials.id })
    .from(adminCredentials)
    .where(eq(adminCredentials.username, username))
    .limit(1);

  if (existing.length > 0) {
    throw new Error(`管理员 ${username} 已存在`);
  }

  const userId = newId();
  const adminId = newId();
  const now = new Date();
  const totpSecret = generateTotpSecret();
  const encryptedTotp = encryptSecret(totpSecret, loadAdminMfaKeyring());
  const passwordHash = await hashPassword(password);

  await db.transaction(async (tx) => {
    await tx.insert(users).values({
      id: userId,
      displayName: username,
      status: "active",
    });

    await tx.insert(adminCredentials).values({
      id: adminId,
      userId,
      username,
      passwordHash,
      passwordAlgorithm: "argon2id",
      passwordChangedAt: now,
      mustChangePassword: true,
      totpSecretCiphertext: encryptedTotp.ciphertext,
      totpSecretIv: encryptedTotp.iv,
      totpKeyVersion: encryptedTotp.keyVersion,
      totpEnabled: true,
      adminRole: role,
      status: "active",
    });

    await tx.insert(userRoles).values({
      userId,
      role: "admin",
      status: "active",
      approvedAt: now,
    });
  });

  const totpUri = buildTotpUri(totpSecret, username);

  console.log("管理员创建成功。以下 TOTP 信息只显示一次，请立即保存：");
  console.log(
    JSON.stringify({ username, role, userId, totpSecret, totpUri }, null, 2),
  );
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });

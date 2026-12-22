import { hash, verify, type Options } from "@node-rs/argon2";

import { DomainError } from "@/lib/shared/errors";

const ARGON2_OPTIONS: Options = {
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
  outputLen: 32,
};

const DUMMY_HASH =
  "$argon2id$v=19$m=19456,t=2,p=1$BOWSzqmyCXWzs1HP8RFY+w$cqZEmVfn2zSgB4eBXuVJjH0QBA/+pjOZa+JW4mkgs2Q";

export function assertPasswordPolicy(password: string): void {
  if (password.length < 12) {
    throw new DomainError("WEAK_PASSWORD", "管理员密码至少需要 12 位");
  }
}

export async function hashPassword(password: string): Promise<string> {
  assertPasswordPolicy(password);

  return hash(password, ARGON2_OPTIONS);
}

export async function verifyPassword(
  passwordHash: string,
  password: string,
): Promise<boolean> {
  if (password.length === 0) {
    return false;
  }

  try {
    return await verify(passwordHash, password, ARGON2_OPTIONS);
  } catch {
    return false;
  }
}

export async function verifyWithDummyHash(password: string): Promise<void> {
  await verifyPassword(DUMMY_HASH, password);
}

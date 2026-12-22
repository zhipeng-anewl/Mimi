import { Secret, TOTP } from "otpauth";

const TOTP_PERIOD_SECONDS = 30;
const TOTP_DIGITS = 6;
const TOTP_WINDOW = 1;

export interface TotpVerification {
  readonly valid: boolean;
  readonly counter?: number;
}

export function generateTotpSecret(): string {
  return new Secret({ size: 20 }).base32;
}

export function buildTotpUri(secret: string, label: string): string {
  return new TOTP({
    issuer: "Mimi",
    label,
    secret,
    digits: TOTP_DIGITS,
    period: TOTP_PERIOD_SECONDS,
  }).toString();
}

export function generateTotpToken(
  secret: string,
  timestamp: number = Date.now(),
): string {
  return TOTP.generate({
    secret,
    digits: TOTP_DIGITS,
    period: TOTP_PERIOD_SECONDS,
    timestamp,
  });
}

export function verifyTotpToken(input: {
  secret: string;
  token: string;
  lastCounter?: number | null;
  timestamp?: number;
}): TotpVerification {
  const token = input.token.replace(/\s/g, "");

  if (!new RegExp(`^\\d{${TOTP_DIGITS}}$`).test(token)) {
    return { valid: false };
  }

  const timestamp = input.timestamp ?? Date.now();
  const delta = TOTP.validate({
    token,
    secret: input.secret,
    digits: TOTP_DIGITS,
    period: TOTP_PERIOD_SECONDS,
    timestamp,
    window: TOTP_WINDOW,
    afterCounter: input.lastCounter ?? null,
  });

  if (delta === null) {
    return { valid: false };
  }

  return {
    valid: true,
    counter:
      TOTP.counter({ period: TOTP_PERIOD_SECONDS, timestamp }) + delta,
  };
}

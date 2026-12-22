import { createHmac, timingSafeEqual } from "node:crypto";

import { requireEnvString } from "@/lib/env";
import { DomainError } from "@/lib/shared/errors";

const MAX_SKEW_SECONDS = 300;

export function verifyJobSignature(
  request: Request,
  rawBody: string,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): void {
  const secret = requireEnvString("INTERNAL_JOB_SECRET");
  const timestamp = request.headers.get("x-job-timestamp");
  const signature = request.headers.get("x-job-signature");

  if (timestamp === null || signature === null) {
    throw new DomainError("JOB_UNAUTHORIZED", "缺少任务签名", 401);
  }

  const parsed = Number(timestamp);

  if (!Number.isFinite(parsed) || Math.abs(nowSeconds - parsed) > MAX_SKEW_SECONDS) {
    throw new DomainError("JOB_UNAUTHORIZED", "任务签名已过期", 401);
  }

  const url = new URL(request.url);
  const message = `${timestamp}\n${request.method}\n${url.pathname}\n${rawBody}\n`;
  const expected = createHmac("sha256", secret).update(message).digest("hex");
  const expectedBuffer = Buffer.from(expected, "utf8");
  const receivedBuffer = Buffer.from(signature, "utf8");

  if (
    expectedBuffer.length !== receivedBuffer.length ||
    !timingSafeEqual(expectedBuffer, receivedBuffer)
  ) {
    throw new DomainError("JOB_UNAUTHORIZED", "任务签名无效", 401);
  }
}

export function buildJobSignature(input: {
  secret: string;
  timestamp: number;
  method: string;
  pathname: string;
  body: string;
}): string {
  const message = `${input.timestamp}\n${input.method}\n${input.pathname}\n${input.body}\n`;

  return createHmac("sha256", input.secret).update(message).digest("hex");
}

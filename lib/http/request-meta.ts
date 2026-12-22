import { createHash } from "node:crypto";

export interface RequestMeta {
  ipHash: string | null;
  userAgent: string | null;
}

export function readRequestMeta(request: Request): RequestMeta {
  const forwardedFor = request.headers.get("x-forwarded-for");
  const realIp = request.headers.get("x-real-ip");
  const rawIp = forwardedFor?.split(",")[0]?.trim() ?? realIp ?? null;

  return {
    ipHash:
      rawIp === null || rawIp.length === 0
        ? null
        : createHash("sha256").update(rawIp).digest("hex"),
    userAgent: request.headers.get("user-agent"),
  };
}

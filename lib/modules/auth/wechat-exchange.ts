import { z } from "zod";

import { getServerEnv } from "@/lib/env";
import { ConfigurationError, DomainError } from "@/lib/shared/errors";

import type { WechatCodeExchange, WechatProfile } from "./user-types";

const wechatResponseSchema = z.object({
  openid: z.string().min(1).optional(),
  unionid: z.string().min(1).optional(),
  errcode: z.number().int().optional(),
  errmsg: z.string().optional(),
  session_key: z.string().optional(),
});

export function createWechatCodeExchange(): WechatCodeExchange {
  return {
    async exchangeCode(code: string): Promise<WechatProfile> {
      const env = getServerEnv();

      if (env.WECHAT_APP_ID === undefined || env.WECHAT_APP_SECRET === undefined) {
        throw new ConfigurationError(
          "WECHAT_APP_ID 或 WECHAT_APP_SECRET 未配置",
        );
      }

      const url = new URL("https://api.weixin.qq.com/sns/jscode2session");
      url.searchParams.set("appid", env.WECHAT_APP_ID);
      url.searchParams.set("secret", env.WECHAT_APP_SECRET);
      url.searchParams.set("js_code", code);
      url.searchParams.set("grant_type", "authorization_code");

      let response: Response;

      try {
        response = await fetch(url, {
          method: "GET",
          signal: AbortSignal.timeout(5_000),
        });
      } catch {
        throw new DomainError(
          "WECHAT_UPSTREAM_UNAVAILABLE",
          "微信登录服务暂时不可用，请稍后重试",
          503,
        );
      }

      if (!response.ok) {
        throw new DomainError(
          "WECHAT_UPSTREAM_UNAVAILABLE",
          "微信登录服务暂时不可用，请稍后重试",
          503,
        );
      }

      const parsed: unknown = await response.json();
      const result = wechatResponseSchema.safeParse(parsed);

      if (
        !result.success ||
        result.data.errcode !== undefined ||
        result.data.openid === undefined
      ) {
        throw new DomainError(
          "WECHAT_LOGIN_FAILED",
          "微信登录失败，请重新打开小程序",
          401,
        );
      }

      return {
        appId: env.WECHAT_APP_ID,
        openid: result.data.openid,
        ...(result.data.unionid === undefined
          ? {}
          : { unionid: result.data.unionid }),
      };
    },
  };
}

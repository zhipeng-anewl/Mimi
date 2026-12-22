import { getServerEnv } from "@/lib/env";
import { ConfigurationError } from "@/lib/shared/errors";

import { createSimulationAdapter } from "./simulation-adapter";
import type { PaymentAdapter } from "./types";
import { createWechatPayAdapter } from "./wechat-adapter";

let cached: PaymentAdapter | null = null;

/**
 * 生产环境只允许微信服务商适配器；缺少商户配置时直接失败，
 * 绝不回退到模拟支付。开发环境默认使用模拟适配器，
 * 可通过 WECHAT_PAY_SIMULATION=false 切换为真实适配器联调。
 */
export function getPaymentAdapter(): PaymentAdapter {
  if (cached !== null) {
    return cached;
  }

  const env = getServerEnv();

  if (env.NODE_ENV === "production") {
    cached = createWechatPayAdapter();
    return cached;
  }

  if (env.WECHAT_PAY_SIMULATION === "false") {
    cached = createWechatPayAdapter();
    return cached;
  }

  cached = createSimulationAdapter();
  return cached;
}

export function assertSimulationAllowed(): void {
  const env = getServerEnv();

  if (env.NODE_ENV === "production" || env.WECHAT_PAY_SIMULATION === "false") {
    throw new ConfigurationError("当前环境不允许模拟支付");
  }
}

export function resetPaymentAdapterForTests(): void {
  cached = null;
}

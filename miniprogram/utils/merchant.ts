import type { MerchantSummary } from "../api/merchants";
import { formatCents } from "./money";

export function merchantInitial(name: string): string {
  const trimmed = name.trim();
  return trimmed.length > 0 ? trimmed.charAt(0) : "店";
}

/**
 * 商家卡片的单行元信息：出餐时长 · 起送价 · 打包费 · 配送方式。
 * 对应 docs/design-tokens.md 3.3 的「商家行信息顺序」。
 */
export function merchantMetaLine(
  merchant: Pick<
    MerchantSummary,
    | "prepMinutes"
    | "minOrderCents"
    | "packFeeCents"
    | "supportsPlatformDelivery"
    | "supportsSelfDelivery"
  >,
): string {
  const parts = [
    `${merchant.prepMinutes} 分钟出餐`,
    `起送 ¥${formatCents(merchant.minOrderCents)}`,
  ];

  if (merchant.packFeeCents > 0) {
    parts.push(`打包 ¥${formatCents(merchant.packFeeCents)}`);
  }

  const methods: string[] = [];

  if (merchant.supportsPlatformDelivery) {
    methods.push("平台配送");
  }

  if (merchant.supportsSelfDelivery) {
    methods.push("商家自送");
  }

  if (methods.length > 0) {
    parts.push(methods.join(" / "));
  }

  return parts.join(" · ");
}

const ORDER_STATUS_LABELS: Record<string, string> = {
  pending_payment: "待支付",
  pending_acceptance: "待接单",
  preparing: "制作中",
  ready: "待取餐",
  delivering: "配送中",
  completed: "已完成",
  cancelled: "已取消",
};

export function orderStatusLabel(status: string): string {
  return ORDER_STATUS_LABELS[status] ?? status;
}

/**
 * 订单状态对应的语义徽章类名，对应 docs/design-tokens.md 3.4：
 * 待支付/待接单 = warning，制作中/待取餐/配送中 = info，已完成 = success，已取消 = neutral。
 */
export function orderStatusBadgeClass(status: string): string {
  switch (status) {
    case "pending_payment":
    case "pending_acceptance":
      return "badge--warning";
    case "preparing":
    case "ready":
    case "delivering":
      return "badge--info";
    case "completed":
      return "badge--success";
    default:
      return "badge--neutral";
  }
}

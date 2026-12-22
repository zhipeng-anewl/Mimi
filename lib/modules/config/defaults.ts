import type { ConfigValueType } from "@/lib/db/schema/enums";

export const CONFIG_DEFINITIONS = {
  "payment.expiry_minutes": {
    defaultValue: 15,
    valueType: "integer",
    description: "待支付订单有效期",
  },
  "merchant.accept_timeout_minutes": {
    defaultValue: 5,
    valueType: "integer",
    description: "商家接单时限",
  },
  "delivery.task_available_timeout_minutes": {
    defaultValue: 10,
    valueType: "integer",
    description: "平台配送任务无人接单时限",
  },
  "delivery.pickup_timeout_minutes": {
    defaultValue: 20,
    valueType: "integer",
    description: "接单后到取餐时限",
  },
  "delivery.delivery_timeout_minutes": {
    defaultValue: 45,
    valueType: "integer",
    description: "取餐后送达时限",
  },
  "delivery.dispatch_wait_minutes": {
    defaultValue: 10,
    valueType: "integer",
    description: "ETA 中的派单等待",
  },
  "delivery.eta_display_buffer_minutes": {
    defaultValue: 5,
    valueType: "integer",
    description: "ETA 展示缓冲",
  },
  "delivery.floor_buffer_minutes_per_floor": {
    defaultValue: 1,
    valueType: "integer",
    description: "每层楼 ETA 缓冲",
  },
  "delivery.max_active_tasks_per_courier": {
    defaultValue: 1,
    valueType: "integer",
    description: "单配送员并发任务上限",
  },
  "delivery.max_reassign_count": {
    defaultValue: 2,
    valueType: "integer",
    description: "同一订单允许的最大改派次数",
  },
  "order.max_item_quantity": {
    defaultValue: 20,
    valueType: "integer",
    description: "单 SKU 最大购买数量",
  },
  "after_sale.window_hours": {
    defaultValue: 24,
    valueType: "integer",
    description: "售后申请窗口",
  },
  "after_sale.auto_complete_hours": {
    defaultValue: 48,
    valueType: "integer",
    description: "售后未处理自动提醒/关闭阈值",
  },
  "platform.commission_rate_bps": {
    defaultValue: 0,
    valueType: "integer",
    description: "平台默认佣金比例（万分比）",
  },
} as const satisfies Record<
  string,
  { defaultValue: unknown; valueType: ConfigValueType; description: string }
>;

export type ConfigKey = keyof typeof CONFIG_DEFINITIONS;
export type ConfigValueFor<K extends ConfigKey> =
  (typeof CONFIG_DEFINITIONS)[K]["defaultValue"];
export type ConfigRecord = {
  [K in ConfigKey]: ConfigValueFor<K>;
};

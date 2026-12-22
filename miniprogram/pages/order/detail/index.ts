import { ensureSessionRole } from "../../../api/auth";
import {
  cancelOrder,
  fetchOrder,
  type PublicOrder,
} from "../../../api/orders";
import {
  createPaymentIntent,
  requestWxPayment,
  simulatePayment,
  waitForPayment,
} from "../../../api/payments";
import { ApiError } from "../../../utils/request";
import { formatCents } from "../../../utils/money";
import {
  clearSession,
  getValidSession,
} from "../../../utils/session";
import {
  orderStatusBadgeClass,
  orderStatusLabel,
} from "../../../utils/status";

interface OrderDetailData {
  loading: boolean;
  cancelling: boolean;
  paying: boolean;
  error: string;
  payNotice: string;
  orderId: string;
  order: PublicOrder | null;
  statusText: string;
  statusClass: string;
  totalLabel: string;
  subtotalLabel: string;
  packFeeLabel: string;
  deliveryFeeLabel: string;
  canCancel: boolean;
  cancelLabel: string;
  canPay: boolean;
}

interface OrderDetailCustom {
  loadOrder(orderId: string): Promise<void>;
  retryLoad(): Promise<void>;
  confirmCancel(): void;
  cancelCurrentOrder(reason: string): Promise<void>;
  payOrder(): Promise<void>;
  goHome(): void;
}

function applyOrder(
  page: WechatMiniprogram.Page.Instance<OrderDetailData, OrderDetailCustom>,
  order: PublicOrder,
): void {
  page.setData({
    order,
    statusText: orderStatusLabel(order.status),
    statusClass: orderStatusBadgeClass(order.status),
    totalLabel: `¥${formatCents(order.totalCents)}`,
    subtotalLabel: `¥${formatCents(order.subtotalCents)}`,
    packFeeLabel: `¥${formatCents(order.packFeeCents)}`,
    deliveryFeeLabel: `¥${formatCents(order.deliveryFeeCents)}`,
    canCancel: order.status === "pending_payment" || order.status === "pending_acceptance",
    cancelLabel:
      order.status === "pending_acceptance" ? "取消订单并退款" : "取消待支付订单",
    canPay: order.status === "pending_payment",
  });
}

Page<OrderDetailData, OrderDetailCustom>({
  data: {
    loading: true,
    cancelling: false,
    paying: false,
    error: "",
    payNotice: "",
    orderId: "",
    order: null,
    statusText: "",
    statusClass: "",
    totalLabel: "",
    subtotalLabel: "",
    packFeeLabel: "",
    deliveryFeeLabel: "",
    canCancel: false,
    cancelLabel: "取消订单",
    canPay: false,
  },

  onLoad(options) {
    const orderId = options.id ?? "";

    if (orderId.length === 0) {
      this.setData({ loading: false, error: "缺少订单编号" });
      return;
    }

    this.setData({ orderId });
    void this.loadOrder(orderId);
  },

  async loadOrder(orderId) {
    const session = await ensureSessionRole("customer");

    if (session === null) {
      this.setData({ loading: false, error: "请先登录" });
      return;
    }

    this.setData({ loading: true, error: "" });

    try {
      const order = await fetchOrder(session.token, orderId);
      applyOrder(this, order);
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 401) {
        clearSession();
        return;
      }
      this.setData({
        error: error instanceof Error ? error.message : "加载订单失败",
      });
    } finally {
      this.setData({ loading: false });
    }
  },

  async retryLoad() {
    if (this.data.orderId.length > 0) {
      await this.loadOrder(this.data.orderId);
    }
  },

  confirmCancel() {
    const order = this.data.order;

    if (order === null) {
      return;
    }

    if (order.status !== "pending_acceptance") {
      wx.showModal({
        title: "取消订单",
        content: "确定取消这个待支付订单吗？库存会立即释放。",
        confirmText: "取消订单",
        confirmColor: "#b42318",
        success: (result) => {
          if (result.confirm) {
            void this.cancelCurrentOrder("");
          }
        },
      });
      return;
    }

    wx.showModal({
      title: "取消订单并退款",
      editable: true,
      placeholderText: "请说明取消原因，例如：等太久 / 点错了",
      confirmText: "确认取消",
      confirmColor: "#b42318",
      success: (result) => {
        if (!result.confirm) {
          return;
        }

        const reason = (result.content ?? "").trim();

        if (reason.length === 0) {
          wx.showToast({ title: "请填写取消原因", icon: "none" });
          return;
        }

        void this.cancelCurrentOrder(reason);
      },
    });
  },

  async cancelCurrentOrder(reason) {
    const order = this.data.order;
    const session = getValidSession();

    if (order === null || session === null || this.data.cancelling) {
      return;
    }

    const wasPaid = order.status === "pending_acceptance";

    this.setData({ cancelling: true, error: "" });

    try {
      const cancelled = await cancelOrder(
        session.token,
        order.id,
        reason.length > 0 ? reason : undefined,
      );
      applyOrder(this, cancelled);

      if (wasPaid) {
        wx.showToast({ title: "已取消，退款处理中", icon: "none" });
      }
    } catch (error) {
      this.setData({
        error: error instanceof Error ? error.message : "取消订单失败",
      });
    } finally {
      this.setData({ cancelling: false });
    }
  },

  async payOrder() {
    const order = this.data.order;
    const session = getValidSession();

    if (order === null || session === null || this.data.paying) {
      return;
    }

    this.setData({ paying: true, error: "", payNotice: "" });

    try {
      const intent = await createPaymentIntent(session.token, order.id);

      if (intent.mode === "simulation") {
        const confirmed = await new Promise<boolean>((resolve) => {
          wx.showModal({
            title: "模拟支付（开发环境）",
            content: `确认模拟支付 ¥${(intent.amountCents / 100).toFixed(2)} 吗？不会产生真实扣款。`,
            confirmText: "模拟支付",
            success: (result) => resolve(result.confirm),
            fail: () => resolve(false),
          });
        });

        if (!confirmed) {
          wx.showToast({ title: "已取消支付", icon: "none" });
          return;
        }

        await simulatePayment(session.token, intent.paymentId);
      } else {
        if (intent.payParams === null) {
          throw new Error("缺少微信支付参数");
        }

        await requestWxPayment(intent.payParams);
      }

      const status = await waitForPayment(session.token, order.id);

      if (status.paymentStatus !== "paid") {
        this.setData({ payNotice: "支付结果确认中，请稍后在订单中查看" });
      }

      await this.loadOrder(order.id);
    } catch (error) {
      const message = error instanceof Error ? error.message : "";

      if (message.toLowerCase().includes("cancel")) {
        wx.showToast({ title: "已取消支付", icon: "none" });
        this.setData({ error: "" });
      } else {
        this.setData({ error: "支付失败，请重试" });
      }
    } finally {
      this.setData({ paying: false });
    }
  },

  goHome() {
    wx.switchTab({ url: "/pages/home/index" });
  },
});

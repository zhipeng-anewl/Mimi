import { ensureSessionRole } from "../../api/auth";
import {
  acceptMerchantOrder,
  completeSelfDelivery,
  fetchMerchantOrder,
  markOrderReady,
  rejectMerchantOrder,
  startSelfDelivery,
  type MerchantOrder,
} from "../../api/merchant-orders";
import { formatCents } from "../../utils/money";
import { ApiError } from "../../utils/request";
import { clearSession, getValidSession } from "../../utils/session";

interface MerchantOrderDetailData {
  loading: boolean;
  acting: boolean;
  error: string;
  orderId: string;
  order: MerchantOrder | null;
  statusText: string;
  totalLabel: string;
  canAct: boolean;
  canReady: boolean;
  canSelfStart: boolean;
  canSelfComplete: boolean;
}

interface MerchantOrderDetailCustom {
  loadOrder(orderId: string): Promise<void>;
  retryLoad(): Promise<void>;
  accept(): Promise<void>;
  reject(): Promise<void>;
  ready(): Promise<void>;
  selfStart(): Promise<void>;
  selfComplete(): Promise<void>;
  runOrderAction(
    action: (token: string, orderId: string) => Promise<unknown>,
    successText: string,
  ): Promise<void>;
  goBack(): void;
}

const STATUS_LABELS: Record<string, string> = {
  pending_payment: "待支付",
  pending_acceptance: "待接单",
  preparing: "制作中",
  ready: "待取餐",
  delivering: "配送中",
  completed: "已完成",
  cancelled: "已取消",
};

Page<MerchantOrderDetailData, MerchantOrderDetailCustom>({
  data: {
    loading: true,
    acting: false,
    error: "",
    orderId: "",
    order: null,
    statusText: "",
    totalLabel: "",
    canAct: false,
    canReady: false,
    canSelfStart: false,
    canSelfComplete: false,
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
    const session = await ensureSessionRole("merchant");

    if (session === null) {
      this.setData({ loading: false, error: "没有商家权限" });
      return;
    }

    this.setData({ loading: true, error: "" });

    try {
      const order = await fetchMerchantOrder(session.token, orderId);
      const self = order.deliveryProvider === "merchant_self";

      this.setData({
        order,
        statusText: STATUS_LABELS[order.status] ?? order.status,
        totalLabel: `¥${formatCents(order.totalCents)}`,
        canAct: order.status === "pending_acceptance",
        canReady: order.status === "preparing",
        canSelfStart: self && order.status === "ready",
        canSelfComplete: self && order.status === "delivering",
      });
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

  async accept() {
    const order = this.data.order;
    const session = getValidSession();

    if (order === null || session === null || this.data.acting) {
      return;
    }

    this.setData({ acting: true, error: "" });

    try {
      await acceptMerchantOrder(session.token, order.id);
      wx.showToast({ title: "已接单", icon: "success" });
      await this.loadOrder(order.id);
    } catch (error) {
      this.setData({
        error: error instanceof Error ? error.message : "接单失败",
      });
    } finally {
      this.setData({ acting: false });
    }
  },

  async reject() {
    const order = this.data.order;
    const session = getValidSession();

    if (order === null || session === null || this.data.acting) {
      return;
    }

    const reason = await new Promise<string | null>((resolve) => {
      wx.showModal({
        title: "拒单原因",
        editable: true,
        placeholderText: "例如：商品售罄 / 无法按时出餐",
        confirmText: "确认拒单",
        confirmColor: "#b42318",
        success: (result) => {
          if (!result.confirm) {
            resolve(null);
            return;
          }

          resolve(result.content ?? "");
        },
        fail: () => resolve(null),
      });
    });

    if (reason === null || reason.trim().length === 0) {
      return;
    }

    this.setData({ acting: true, error: "" });

    try {
      await rejectMerchantOrder(session.token, order.id, reason.trim());
      wx.showToast({ title: "已拒单并退款", icon: "success" });
      await this.loadOrder(order.id);
    } catch (error) {
      this.setData({
        error: error instanceof Error ? error.message : "拒单失败",
      });
    } finally {
      this.setData({ acting: false });
    }
  },

  async ready() {
    await this.runOrderAction((token, id) => markOrderReady(token, id), "已出餐");
  },

  async selfStart() {
    await this.runOrderAction(
      (token, id) => startSelfDelivery(token, id),
      "已开始配送",
    );
  },

  async selfComplete() {
    await this.runOrderAction(
      (token, id) => completeSelfDelivery(token, id),
      "已完成配送",
    );
  },

  async runOrderAction(
    action: (token: string, orderId: string) => Promise<unknown>,
    successText: string,
  ) {
    const order = this.data.order;
    const session = getValidSession();

    if (order === null || session === null || this.data.acting) {
      return;
    }

    this.setData({ acting: true, error: "" });

    try {
      await action(session.token, order.id);
      wx.showToast({ title: successText, icon: "success" });
      await this.loadOrder(order.id);
    } catch (error) {
      this.setData({
        error: error instanceof Error ? error.message : "操作失败",
      });
    } finally {
      this.setData({ acting: false });
    }
  },

  goBack() {
    wx.navigateBack({ delta: 1 });
  },
});

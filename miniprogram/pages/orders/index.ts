import { ensureSessionRole } from "../../api/auth";
import {
  cancelOrder as requestCancelOrder,
  fetchOrders,
  type PublicOrder,
} from "../../api/orders";
import { formatCents } from "../../utils/money";
import { ApiError } from "../../utils/request";
import { clearSession } from "../../utils/session";
import {
  orderStatusBadgeClass,
  orderStatusLabel,
} from "../../utils/status";

type TabKey = "active" | "done";

interface OrderRow {
  id: string;
  orderNo: string;
  merchantName: string;
  status: string;
  statusText: string;
  statusClass: string;
  totalLabel: string;
  timeLabel: string;
  summary: string;
  canPay: boolean;
  canCancel: boolean;
}

interface OrdersData {
  loading: boolean;
  loggedIn: boolean;
  error: string;
  tab: TabKey;
  allRows: OrderRow[];
  rows: OrderRow[];
  activeCount: number;
  actingId: string;
}

interface OrdersCustom {
  loadOrders(): Promise<void>;
  retryLoad(): Promise<void>;
  selectTab(event: WechatMiniprogram.TouchEvent): void;
  openOrder(event: WechatMiniprogram.TouchEvent): void;
  cancelOrder(event: WechatMiniprogram.TouchEvent): Promise<void>;
  goLogin(): void;
  goHome(): void;
}

const ACTIVE_STATUSES = [
  "pending_payment",
  "pending_acceptance",
  "preparing",
  "ready",
  "delivering",
];

function pad(value: number): string {
  return value < 10 ? `0${value}` : `${value}`;
}

function formatTime(value: string): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

function filterRows(allRows: OrderRow[], tab: TabKey): OrderRow[] {
  const active = tab === "active";

  return allRows.filter((row) =>
    active
      ? ACTIVE_STATUSES.includes(row.status)
      : !ACTIVE_STATUSES.includes(row.status),
  );
}

function toRow(order: PublicOrder): OrderRow {
  const first = order.items[0];
  const quantity = order.items.reduce((sum, item) => sum + item.quantity, 0);
  const summary =
    first === undefined
      ? "暂无商品"
      : `${first.productName}${order.items.length > 1 ? " 等" : ""} ${quantity} 件`;

  return {
    id: order.id,
    orderNo: order.orderNo,
    merchantName: order.merchantName,
    status: order.status,
    statusText: orderStatusLabel(order.status),
    statusClass: orderStatusBadgeClass(order.status),
    totalLabel: `¥${formatCents(order.totalCents)}`,
    timeLabel: formatTime(order.createdAt),
    summary,
    canPay: order.status === "pending_payment",
    canCancel:
      order.status === "pending_payment" ||
      order.status === "pending_acceptance",
  };
}

Page<OrdersData, OrdersCustom>({
  data: {
    loading: true,
    loggedIn: false,
    error: "",
    tab: "active",
    allRows: [],
    rows: [],
    activeCount: 0,
    actingId: "",
  },

  onShow() {
    void this.loadOrders();
  },

  async onPullDownRefresh() {
    await this.loadOrders();
    wx.stopPullDownRefresh();
  },

  async loadOrders() {
    const session = await ensureSessionRole("customer");

    if (session === null) {
      this.setData({
        loading: false,
        loggedIn: false,
        allRows: [],
        rows: [],
        activeCount: 0,
      });
      return;
    }

    this.setData({ loading: true, loggedIn: true, error: "" });

    try {
      const orders = await fetchOrders(session.token);
      const allRows = orders.map(toRow);
      const activeCount = allRows.filter((row) =>
        ACTIVE_STATUSES.includes(row.status),
      ).length;

      this.setData({
        allRows,
        activeCount,
        rows: filterRows(allRows, this.data.tab),
      });
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 401) {
        clearSession();
        this.setData({ loggedIn: false, allRows: [], rows: [], activeCount: 0 });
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
    await this.loadOrders();
  },

  selectTab(event) {
    const tab = event.currentTarget.dataset.tab as TabKey | undefined;

    if (tab === undefined || tab === this.data.tab) {
      return;
    }

    this.setData({ tab, rows: filterRows(this.data.allRows, tab) });
  },

  openOrder(event) {
    const orderId = event.currentTarget.dataset.id as string | undefined;

    if (orderId === undefined) {
      return;
    }

    wx.navigateTo({ url: `/pages/order/detail/index?id=${orderId}` });
  },

  async cancelOrder(event) {
    const orderId = event.currentTarget.dataset.id as string | undefined;
    const session = await ensureSessionRole("customer");

    if (orderId === undefined || session === null || this.data.actingId) {
      return;
    }

    const row = this.data.allRows.find((item) => item.id === orderId);

    if (row === undefined) {
      return;
    }

    const paid = row.status === "pending_acceptance";
    const reason = await new Promise<string | null>((resolve) => {
      wx.showModal({
        title: paid ? "取消订单并退款" : "取消订单",
        content: paid ? "" : "确定取消这个待支付订单吗？库存会立即释放。",
        editable: paid,
        placeholderText: paid ? "请说明取消原因，例如：等太久" : "",
        confirmText: "确认取消",
        confirmColor: "#b42318",
        success: (result) =>
          resolve(result.confirm ? (result.content ?? "") : null),
        fail: () => resolve(null),
      });
    });

    if (reason === null) {
      return;
    }

    const trimmed = reason.trim();

    if (paid && trimmed.length === 0) {
      wx.showToast({ title: "请填写取消原因", icon: "none" });
      return;
    }

    this.setData({ actingId: orderId, error: "" });

    try {
      await requestCancelOrder(
        session.token,
        orderId,
        trimmed.length > 0 ? trimmed : undefined,
      );
      wx.showToast({
        title: paid ? "已取消，退款处理中" : "已取消",
        icon: "none",
      });
      await this.loadOrders();
    } catch (error) {
      this.setData({
        error: error instanceof Error ? error.message : "取消订单失败",
      });
    } finally {
      this.setData({ actingId: "" });
    }
  },

  goLogin() {
    wx.navigateTo({ url: "/pages/login/login" });
  },

  goHome() {
    wx.switchTab({ url: "/pages/home/index" });
  },
});

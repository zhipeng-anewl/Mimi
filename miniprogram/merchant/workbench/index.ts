import { ensureSessionRole } from "../../api/auth";
import {
  createMerchantProduct,
  fetchMerchantDashboard,
  fetchMerchantProducts,
  setProductSoldOut,
  updateMerchantProfile,
  updateMerchantProduct,
  type MerchantDashboardResult,
} from "../../api/merchant";
import {
  acceptMerchantOrder,
  fetchMerchantOrders,
  markOrderReady,
  type MerchantOrder,
} from "../../api/merchant-orders";
import type { MerchantSummary } from "../../api/merchants";
import { merchantInitial } from "../../utils/merchant";
import { formatCents } from "../../utils/money";
import { ApiError } from "../../utils/request";
import { clearSession, getValidSession } from "../../utils/session";

type WorkbenchTab = "orders" | "menu";

interface InputEvent {
  detail: { value: string };
}

interface OrderRow {
  id: string;
  orderNo: string;
  status: string;
  statusText: string;
  statusClass: string;
  totalLabel: string;
  timeLabel: string;
  summary: string;
  addressLabel: string;
  deliveryLabel: string;
  canAccept: boolean;
  canReady: boolean;
}

interface ProductRow {
  id: string;
  name: string;
  description: string;
  initial: string;
  priceLabel: string;
  statusText: string;
  statusClass: string;
  skuCount: number;
  soldOut: boolean;
  soldOutLabel: string;
}

interface WorkbenchData {
  loading: boolean;
  error: string;
  noMerchant: boolean;
  merchant: MerchantSummary | null;
  staffRole: string;
  productCount: number;
  pendingAcceptanceCount: number;
  todayOrderCount: number;
  todayRevenueLabel: string;
  newOrderNotice: boolean;
  toggling: boolean;
  tab: WorkbenchTab;
  orderStatus: string;
  orderFilters: { key: string; label: string }[];
  orders: OrderRow[];
  ordersLoading: boolean;
  actingOrderId: string;
  products: ProductRow[];
  menuLoading: boolean;
  soldOutBusyId: string;
  showCreate: boolean;
  submitting: boolean;
  newName: string;
  newDescription: string;
  newPriceYuan: string;
  newStock: string;
}

interface WorkbenchCustom {
  loadPage(): Promise<void>;
  retryLoad(): Promise<void>;
  applyDashboard(dashboard: MerchantDashboardResult): void;
  startPolling(): void;
  stopPolling(): void;
  pollPendingCount(): Promise<void>;
  playNewOrderAlert(): void;
  viewPendingOrders(): void;
  dismissNotice(): void;
  loadTab(tab: WorkbenchTab): Promise<void>;
  switchTab(event: WechatMiniprogram.TouchEvent): void;
  toggleAccepting(): Promise<void>;
  loadOrders(status?: string): Promise<void>;
  selectOrderStatus(event: WechatMiniprogram.TouchEvent): void;
  acceptOrder(event: WechatMiniprogram.TouchEvent): Promise<void>;
  readyOrder(event: WechatMiniprogram.TouchEvent): Promise<void>;
  openOrder(event: WechatMiniprogram.TouchEvent): void;
  loadMenu(): Promise<void>;
  toggleCreate(): void;
  onNewNameInput(event: InputEvent): void;
  onNewDescriptionInput(event: InputEvent): void;
  onNewPriceInput(event: InputEvent): void;
  onNewStockInput(event: InputEvent): void;
  createProduct(): Promise<void>;
  editProduct(event: WechatMiniprogram.TouchEvent): void;
  toggleProductStatus(event: WechatMiniprogram.TouchEvent): Promise<void>;
  toggleProductSoldOut(event: WechatMiniprogram.TouchEvent): Promise<void>;
  goStock(event: WechatMiniprogram.TouchEvent): void;
  goApply(): void;
  goLogin(): void;
  backToCustomer(): Promise<void>;
}

const PENDING_POLL_INTERVAL_MS = 12_000;
let pendingPollTimer: ReturnType<typeof setInterval> | null = null;
let newOrderAudio: WechatMiniprogram.InnerAudioContext | null = null;

const ORDER_STATUS_LABELS: Record<string, string> = {
  pending_payment: "待支付",
  pending_acceptance: "待接单",
  preparing: "制作中",
  ready: "待取餐",
  delivering: "配送中",
  completed: "已完成",
  cancelled: "已取消",
};

const ORDER_STATUS_CLASSES: Record<string, string> = {
  pending_payment: "badge--warning",
  pending_acceptance: "badge--warning",
  preparing: "badge--info",
  ready: "badge--info",
  delivering: "badge--info",
  completed: "badge--success",
  cancelled: "badge--neutral",
};

const ORDER_FILTERS: { key: string; label: string }[] = [
  { key: "pending_acceptance", label: "待接单" },
  { key: "", label: "全部" },
  { key: "preparing", label: "制作中" },
  { key: "ready", label: "待取餐" },
  { key: "delivering", label: "配送中" },
  { key: "completed", label: "已完成" },
  { key: "cancelled", label: "已取消" },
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

function deliveryLabel(order: MerchantOrder): string {
  return order.deliveryMethod === "downstairs" ? "送至楼下" : "送至门口";
}

function toOrderRow(order: MerchantOrder): OrderRow {
  const first = order.items[0];
  const quantity = order.items.reduce((sum, item) => sum + item.quantity, 0);

  return {
    id: order.id,
    orderNo: order.orderNo,
    status: order.status,
    statusText: ORDER_STATUS_LABELS[order.status] ?? order.status,
    statusClass: ORDER_STATUS_CLASSES[order.status] ?? "badge--neutral",
    totalLabel: `¥${formatCents(order.totalCents)}`,
    timeLabel: formatTime(order.createdAt),
    summary:
      first === undefined
        ? "暂无商品"
        : `${first.productName}${order.items.length > 1 ? " 等" : ""} ${quantity} 件`,
    addressLabel: `${order.address.buildingName} ${order.address.floor}层 ${order.address.room}`,
    deliveryLabel: deliveryLabel(order),
    canAccept: order.status === "pending_acceptance",
    canReady: order.status === "preparing",
  };
}

function productStatus(
  status: string,
  soldOut: boolean,
): { text: string; className: string } {
  if (status === "hidden") {
    return { text: "已下架", className: "badge--neutral" };
  }

  if (status === "draft") {
    return { text: "草稿", className: "badge--neutral" };
  }

  if (soldOut) {
    return { text: "售罄", className: "badge--warning" };
  }

  return { text: "在售", className: "badge--success" };
}

Page<WorkbenchData, WorkbenchCustom>({
  data: {
    loading: true,
    error: "",
    noMerchant: false,
    merchant: null,
    staffRole: "",
    productCount: 0,
    pendingAcceptanceCount: 0,
    todayOrderCount: 0,
    todayRevenueLabel: "¥0.00",
    newOrderNotice: false,
    toggling: false,
    tab: "orders",
    orderStatus: "pending_acceptance",
    orderFilters: ORDER_FILTERS,
    orders: [],
    ordersLoading: false,
    actingOrderId: "",
    products: [],
    menuLoading: false,
    soldOutBusyId: "",
    showCreate: false,
    submitting: false,
    newName: "",
    newDescription: "",
    newPriceYuan: "",
    newStock: "",
  },

  onShow() {
    try {
      wx.setInnerAudioOption({ obeyMuteSwitch: false, mixWithOther: true });
    } catch {
      // 部分基础库不支持该接口，忽略即可，仍有震动提醒。
    }

    this.startPolling();
    void this.loadPage();
  },

  onHide() {
    this.stopPolling();
  },

  onUnload() {
    this.stopPolling();

    if (newOrderAudio !== null) {
      newOrderAudio.destroy();
      newOrderAudio = null;
    }
  },

  async onPullDownRefresh() {
    await this.loadPage();
    wx.stopPullDownRefresh();
  },

  async loadPage() {
    const stored = getValidSession();

    if (stored === null) {
      this.goLogin();
      return;
    }

    this.setData({ loading: true, error: "", noMerchant: false });

    try {
      const session = await ensureSessionRole("merchant");

      if (session === null) {
        this.setData({ noMerchant: true, merchant: null });
        return;
      }

      const dashboard: MerchantDashboardResult = await fetchMerchantDashboard(
        session.token,
      );

      this.applyDashboard(dashboard);
      await this.loadTab(this.data.tab);
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 401) {
        clearSession();
        this.goLogin();
        return;
      }

      if (error instanceof ApiError && error.statusCode === 403) {
        this.setData({ noMerchant: true, merchant: null });
        return;
      }

      this.setData({
        error: error instanceof Error ? error.message : "加载商家工作台失败",
      });
    } finally {
      this.setData({ loading: false });
    }
  },

  applyDashboard(dashboard: MerchantDashboardResult) {
    this.setData({
      merchant: dashboard.merchant,
      productCount: dashboard.productCount,
      pendingAcceptanceCount: dashboard.pendingAcceptanceCount,
      todayOrderCount: dashboard.todayOrderCount,
      todayRevenueLabel: `¥${formatCents(dashboard.todayRevenueCents)}`,
      newOrderNotice:
        dashboard.pendingAcceptanceCount === 0
          ? false
          : this.data.newOrderNotice,
      staffRole: dashboard.staffRole,
    });
  },

  async retryLoad() {
    await this.loadPage();
  },

  startPolling() {
    this.stopPolling();
    pendingPollTimer = setInterval(() => {
      void this.pollPendingCount();
    }, PENDING_POLL_INTERVAL_MS);
  },

  stopPolling() {
    if (pendingPollTimer !== null) {
      clearInterval(pendingPollTimer);
      pendingPollTimer = null;
    }
  },

  async pollPendingCount() {
    const session = getValidSession();

    if (
      session === null ||
      this.data.noMerchant ||
      this.data.merchant === null
    ) {
      return;
    }

    try {
      const dashboard = await fetchMerchantDashboard(session.token);
      const previous = this.data.pendingAcceptanceCount;
      const hasNewOrder = dashboard.pendingAcceptanceCount > previous;

      this.applyDashboard(dashboard);

      if (!hasNewOrder) {
        return;
      }

      this.setData({ newOrderNotice: true });
      this.playNewOrderAlert();

      if (
        this.data.tab === "orders" &&
        this.data.orderStatus === "pending_acceptance"
      ) {
        void this.loadOrders();
      }
    } catch {
      // 轮询失败保持静默，避免频繁打断商家操作。
    }
  },

  playNewOrderAlert() {
    try {
      wx.vibrateLong();
    } catch {
      // 忽略不支持震动的环境。
    }

    try {
      if (newOrderAudio === null) {
        newOrderAudio = wx.createInnerAudioContext();
        newOrderAudio.src = "/assets/sounds/new-order.wav";
        newOrderAudio.onError(() => {
          // 音频失败时保留震动与页面提示。
        });
      }

      newOrderAudio.stop();
      newOrderAudio.play();
    } catch {
      // 忽略音频初始化失败。
    }
  },

  viewPendingOrders() {
    this.setData({
      tab: "orders",
      orderStatus: "pending_acceptance",
      newOrderNotice: false,
    });
    void this.loadOrders("pending_acceptance");
  },

  dismissNotice() {
    this.setData({ newOrderNotice: false });
  },

  async loadTab(tab) {
    if (tab === "orders") {
      await this.loadOrders();
      return;
    }

    await this.loadMenu();
  },

  switchTab(event) {
    const tab = event.currentTarget.dataset.tab as WorkbenchTab | undefined;

    if (tab === undefined || tab === this.data.tab) {
      return;
    }

    this.setData({ tab });
    void this.loadTab(tab);
  },

  async toggleAccepting() {
    const merchant = this.data.merchant;

    if (merchant === null || this.data.toggling) {
      return;
    }

    const session = getValidSession();

    if (session === null) {
      this.goLogin();
      return;
    }

    this.setData({ toggling: true, error: "" });

    try {
      const updated = await updateMerchantProfile(session.token, {
        acceptingOrders: !merchant.acceptingOrders,
      });
      this.setData({ merchant: updated });
      wx.showToast({
        title: updated.acceptingOrders ? "已开始接单" : "已暂停接单",
        icon: "success",
      });
    } catch (error) {
      this.setData({
        error: error instanceof Error ? error.message : "更新营业状态失败",
      });
    } finally {
      this.setData({ toggling: false });
    }
  },

  async loadOrders(status) {
    const session = getValidSession();

    if (session === null) {
      return;
    }

    const filter = status ?? this.data.orderStatus;

    this.setData({ ordersLoading: true });

    try {
      const orders = await fetchMerchantOrders(
        session.token,
        filter.length === 0 ? undefined : filter,
      );

      this.setData({ orders: orders.map(toOrderRow) });
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 401) {
        clearSession();
        this.goLogin();
        return;
      }

      this.setData({
        error: error instanceof Error ? error.message : "加载订单失败",
      });
    } finally {
      this.setData({ ordersLoading: false });
    }
  },

  selectOrderStatus(event) {
    const status = event.currentTarget.dataset.status;

    if (typeof status !== "string" || status === this.data.orderStatus) {
      return;
    }

    this.setData({ orderStatus: status });
    void this.loadOrders(status);
  },

  async acceptOrder(event) {
    const orderId = event.currentTarget.dataset.id as string | undefined;
    const session = getValidSession();

    if (orderId === undefined || session === null || this.data.actingOrderId) {
      return;
    }

    this.setData({ actingOrderId: orderId, error: "" });

    try {
      await acceptMerchantOrder(session.token, orderId);
      wx.showToast({ title: "已接单", icon: "success" });
      await this.loadOrders();
      this.setData({
        pendingAcceptanceCount: Math.max(
          0,
          this.data.pendingAcceptanceCount - 1,
        ),
      });
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 0) {
        await this.loadPage();
        wx.showToast({ title: "网络波动，已刷新状态", icon: "none" });
        this.setData({ error: "" });
      } else {
        this.setData({
          error: error instanceof Error ? error.message : "接单失败",
        });
      }
    } finally {
      this.setData({ actingOrderId: "" });
    }
  },

  async readyOrder(event) {
    const orderId = event.currentTarget.dataset.id as string | undefined;
    const session = getValidSession();

    if (orderId === undefined || session === null || this.data.actingOrderId) {
      return;
    }

    this.setData({ actingOrderId: orderId, error: "" });

    try {
      await markOrderReady(session.token, orderId);
      wx.showToast({ title: "已出餐", icon: "success" });
      await this.loadOrders();
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 0) {
        await this.loadPage();
        wx.showToast({ title: "网络波动，已刷新状态", icon: "none" });
        this.setData({ error: "" });
      } else {
        this.setData({
          error: error instanceof Error ? error.message : "更新出餐状态失败",
        });
      }
    } finally {
      this.setData({ actingOrderId: "" });
    }
  },

  openOrder(event) {
    const orderId = event.currentTarget.dataset.id as string | undefined;

    if (orderId !== undefined) {
      wx.navigateTo({
        url: `/merchant/order-detail/index?id=${orderId}`,
      });
    }
  },

  async loadMenu() {
    const session = getValidSession();

    if (session === null) {
      return;
    }

    this.setData({ menuLoading: true });

    try {
      const products = await fetchMerchantProducts(session.token);

      this.setData({
        products: products.map((product) => {
          const prices = product.skus.map((sku) => sku.priceCents);
          const minPrice = prices.length > 0 ? Math.min(...prices) : null;
          const soldOut =
            product.skus.length > 0 &&
            product.skus.every(
              (sku) => sku.soldOut || sku.status === "sold_out",
            );
          const status = productStatus(product.status, soldOut);

          return {
            id: product.id,
            name: product.name,
            description: product.description,
            initial: merchantInitial(product.name),
            priceLabel:
              minPrice === null
                ? "未定价"
                : `¥${formatCents(minPrice)}${product.skus.length > 1 ? " 起" : ""}`,
            statusText: status.text,
            statusClass: status.className,
            skuCount: product.skus.length,
            soldOut,
            soldOutLabel: soldOut ? "恢复" : "售罄",
          };
        }),
      });
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 401) {
        clearSession();
        this.goLogin();
        return;
      }

      this.setData({
        error: error instanceof Error ? error.message : "加载菜单失败",
      });
    } finally {
      this.setData({ menuLoading: false });
    }
  },

  toggleCreate() {
    this.setData({ showCreate: !this.data.showCreate, error: "" });
  },

  onNewNameInput(event) {
    this.setData({ newName: event.detail.value });
  },

  onNewDescriptionInput(event) {
    this.setData({ newDescription: event.detail.value });
  },

  onNewPriceInput(event) {
    this.setData({ newPriceYuan: event.detail.value });
  },

  onNewStockInput(event) {
    this.setData({ newStock: event.detail.value });
  },

  async createProduct() {
    if (this.data.submitting) {
      return;
    }

    const session = getValidSession();

    if (session === null) {
      return;
    }

    const name = this.data.newName.trim();
    const price = Number(this.data.newPriceYuan);
    const stock = Number(this.data.newStock);

    if (name.length === 0) {
      this.setData({ error: "请填写商品名称" });
      return;
    }

    if (!Number.isFinite(price) || price < 0) {
      this.setData({ error: "请填写正确价格" });
      return;
    }

    if (!Number.isInteger(stock) || stock < 0) {
      this.setData({ error: "请填写正确库存" });
      return;
    }

    this.setData({ submitting: true, error: "" });

    try {
      await createMerchantProduct(session.token, {
        name,
        description: this.data.newDescription.trim(),
        status: "active",
        skus: [
          {
            name: "默认",
            priceCents: Math.round(price * 100),
            stockQuantity: stock,
            unlimitedStock: false,
          },
        ],
      });

      this.setData({
        showCreate: false,
        newName: "",
        newDescription: "",
        newPriceYuan: "",
        newStock: "",
        productCount: this.data.productCount + 1,
      });
      wx.showToast({ title: "已添加", icon: "success" });
      await this.loadMenu();
    } catch (error) {
      this.setData({
        error: error instanceof Error ? error.message : "创建商品失败",
      });
    } finally {
      this.setData({ submitting: false });
    }
  },

  editProduct(event) {
    const productId = event.currentTarget.dataset.id as string | undefined;

    if (productId !== undefined) {
      wx.navigateTo({
        url: `/merchant/product-edit/index?id=${productId}`,
      });
    }
  },

  async toggleProductStatus(event) {
    const session = getValidSession();
    const productId = event.currentTarget.dataset.id as string | undefined;
    const status = event.currentTarget.dataset.status as string | undefined;

    if (
      session === null ||
      productId === undefined ||
      (status !== "active" && status !== "hidden")
    ) {
      return;
    }

    try {
      await updateMerchantProduct(session.token, productId, {
        status: status === "active" ? "hidden" : "active",
      });
      await this.loadMenu();
    } catch (error) {
      this.setData({
        error: error instanceof Error ? error.message : "更新商品状态失败",
      });
    }
  },

  async toggleProductSoldOut(event) {
    const session = getValidSession();
    const productId = event.currentTarget.dataset.id as string | undefined;
    const action = event.currentTarget.dataset.action as string | undefined;

    if (
      session === null ||
      productId === undefined ||
      this.data.soldOutBusyId.length > 0
    ) {
      return;
    }

    this.setData({ soldOutBusyId: productId, error: "" });

    try {
      await setProductSoldOut(session.token, productId, action === "sold-out");
      wx.showToast({
        title: action === "sold-out" ? "已标记售罄" : "已恢复在售",
        icon: "success",
      });
      await this.loadMenu();
    } catch (error) {
      this.setData({
        error: error instanceof Error ? error.message : "更新售罄状态失败",
      });
    } finally {
      this.setData({ soldOutBusyId: "" });
    }
  },

  goStock(event) {
    const productId = event.currentTarget.dataset.id as string | undefined;
    const query = productId === undefined ? "" : `?id=${productId}`;
    wx.navigateTo({ url: `/merchant/stock/index${query}` });
  },

  goApply() {
    wx.navigateTo({ url: "/pages/merchant-apply/index" });
  },

  goLogin() {
    wx.navigateTo({ url: "/pages/login/login" });
  },

  async backToCustomer() {
    try {
      await ensureSessionRole("customer");
    } finally {
      wx.switchTab({ url: "/pages/home/index" });
    }
  },
});

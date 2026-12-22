import { fetchAccountRoles, type CourierStatus } from "../../api/account";
import { ensureSessionRole } from "../../api/auth";
import {
  acceptTask,
  completeTask,
  fetchCourierProfile,
  fetchCurrentTask,
  fetchDeliveryHistory,
  fetchTaskPool,
  pickupTask,
  reportTaskIssue,
  setCourierAvailability,
  startTask,
  type CourierProfile,
  type TaskDetail,
  type TaskPoolItem,
} from "../../api/delivery";
import { formatCents } from "../../utils/money";
import { ApiError } from "../../utils/request";
import { clearSession, getValidSession } from "../../utils/session";

type WorkbenchState = "login" | "none" | "pending" | "ready";
type WorkbenchTab = "pool" | "current" | "history";

interface PoolRow extends TaskPoolItem {
  feeLabel: string;
}

interface CurrentRow extends TaskDetail {
  feeLabel: string;
  statusText: string;
  addressLabel: string;
  canPickup: boolean;
  canStart: boolean;
  canComplete: boolean;
  canIssue: boolean;
}

interface HistoryRow extends TaskDetail {
  feeLabel: string;
  statusText: string;
}

interface SwitchEvent {
  detail: { value: boolean };
}

interface CourierWorkbenchData {
  loading: boolean;
  error: string;
  state: WorkbenchState;
  statusText: string;
  profile: CourierProfile | null;
  online: boolean;
  toggling: boolean;
  applying: boolean;
  tab: WorkbenchTab;
  todayCompleted: number;
  todayFeeLabel: string;
  pool: PoolRow[];
  poolLoading: boolean;
  current: CurrentRow[];
  currentLoading: boolean;
  history: HistoryRow[];
  historyLoading: boolean;
  actingId: string;
}

interface CourierWorkbenchCustom {
  loadPage(): Promise<void>;
  retryLoad(): Promise<void>;
  loadTab(tab: WorkbenchTab): Promise<void>;
  loadPool(): Promise<void>;
  loadCurrent(): Promise<void>;
  loadHistory(): Promise<void>;
  switchTab(event: WechatMiniprogram.TouchEvent): void;
  toggleOnline(event: SwitchEvent): Promise<void>;
  apply(): Promise<void>;
  acceptPoolTask(event: WechatMiniprogram.TouchEvent): Promise<void>;
  pickup(event: WechatMiniprogram.TouchEvent): Promise<void>;
  start(event: WechatMiniprogram.TouchEvent): Promise<void>;
  complete(event: WechatMiniprogram.TouchEvent): Promise<void>;
  issue(event: WechatMiniprogram.TouchEvent): Promise<void>;
  runTaskAction(
    event: WechatMiniprogram.TouchEvent,
    action: (token: string, taskId: string) => Promise<TaskDetail>,
    successText: string,
  ): Promise<void>;
  goLogin(): void;
  backToCustomer(): Promise<void>;
}

const TASK_STATUS_LABELS: Record<string, string> = {
  available: "待接单",
  accepted: "已接单",
  picked_up: "已取餐",
  delivering: "配送中",
  completed: "已完成",
  cancelled: "已取消",
  issue_pending: "异常待处理",
  expired: "已过期",
};

const COURIER_STATUS_LABELS: Record<CourierStatus, string> = {
  pending: "审核中",
  approved: "已通过审核",
  rejected: "审核未通过",
  suspended: "已暂停",
};

function poolRow(task: TaskPoolItem): PoolRow {
  return { ...task, feeLabel: `¥${formatCents(task.deliveryFeeCents)}` };
}

function currentRow(task: TaskDetail): CurrentRow {
  return {
    ...task,
    feeLabel: `¥${formatCents(task.deliveryFeeCents)}`,
    statusText: TASK_STATUS_LABELS[task.status] ?? task.status,
    addressLabel: `${task.buildingName} ${task.floor}层${
      task.room !== null ? ` ${task.room}` : ""
    }`,
    canPickup: task.status === "accepted",
    canStart: task.status === "picked_up",
    canComplete: task.status === "delivering",
    canIssue:
      task.status === "accepted" ||
      task.status === "picked_up" ||
      task.status === "delivering",
  };
}

function isSameDay(value: string | null, now: Date): boolean {
  if (value === null) {
    return false;
  }

  const date = new Date(value);

  return (
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()
  );
}

function summarizeToday(history: TaskDetail[]): {
  count: number;
  feeLabel: string;
} {
  const now = new Date();
  const done = history.filter(
    (task) => task.status === "completed" && isSameDay(task.deliveredAt, now),
  );
  const feeCents = done.reduce(
    (sum, task) => sum + (task.courierFeeCents ?? 0),
    0,
  );

  return {
    count: done.length,
    feeLabel: feeCents > 0 ? `¥${formatCents(feeCents)}` : "",
  };
}

Page<CourierWorkbenchData, CourierWorkbenchCustom>({
  data: {
    loading: true,
    error: "",
    state: "login",
    statusText: "",
    profile: null,
    online: false,
    toggling: false,
    applying: false,
    tab: "pool",
    todayCompleted: 0,
    todayFeeLabel: "",
    pool: [],
    poolLoading: false,
    current: [],
    currentLoading: false,
    history: [],
    historyLoading: false,
    actingId: "",
  },

  onShow() {
    void this.loadPage();
  },

  async onPullDownRefresh() {
    await this.loadPage();
    wx.stopPullDownRefresh();
  },

  async loadPage() {
    const stored = getValidSession();

    if (stored === null) {
      this.setData({ loading: false, state: "login" });
      return;
    }

    this.setData({ loading: true, error: "" });

    try {
      const account = await fetchAccountRoles(stored.token);
      const status = account.courier?.status ?? null;

      if (status === null) {
        this.setData({ loading: false, state: "none", profile: null });
        return;
      }

      if (status !== "approved") {
        this.setData({
          loading: false,
          state: "pending",
          statusText: COURIER_STATUS_LABELS[status],
          profile: null,
        });
        return;
      }

      const session = await ensureSessionRole("courier");

      if (session === null) {
        this.setData({
          loading: false,
          state: "pending",
          statusText: "账号尚未开通配送员角色",
          profile: null,
        });
        return;
      }

      const profile = await fetchCourierProfile(session.token);

      this.setData({
        state: "ready",
        profile,
        online: profile.availabilityStatus === "online",
      });

      await this.loadHistory();
      await this.loadTab(this.data.tab);
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 401) {
        clearSession();
        this.setData({ state: "login", loading: false });
        return;
      }

      this.setData({
        error: error instanceof Error ? error.message : "加载配送信息失败",
      });
    } finally {
      this.setData({ loading: false });
    }
  },

  async retryLoad() {
    await this.loadPage();
  },

  async loadTab(tab) {
    if (tab === "pool") {
      await this.loadPool();
      return;
    }

    if (tab === "current") {
      await this.loadCurrent();
      return;
    }

    await this.loadHistory();
  },

  async loadPool() {
    const session = getValidSession();

    if (session === null) {
      return;
    }

    this.setData({ poolLoading: true });

    try {
      const pool = await fetchTaskPool(session.token);
      this.setData({ pool: pool.map(poolRow) });
    } catch (error) {
      this.setData({
        error: error instanceof Error ? error.message : "加载任务池失败",
      });
    } finally {
      this.setData({ poolLoading: false });
    }
  },

  async loadCurrent() {
    const session = getValidSession();

    if (session === null) {
      return;
    }

    this.setData({ currentLoading: true });

    try {
      const current = await fetchCurrentTask(session.token);
      this.setData({ current: current === null ? [] : [currentRow(current)] });
    } catch (error) {
      this.setData({
        error: error instanceof Error ? error.message : "加载进行中任务失败",
      });
    } finally {
      this.setData({ currentLoading: false });
    }
  },

  async loadHistory() {
    const session = getValidSession();

    if (session === null) {
      return;
    }

    this.setData({ historyLoading: true });

    try {
      const history = await fetchDeliveryHistory(session.token);
      const today = summarizeToday(history);

      this.setData({
        history: history.map((task) => ({
          ...currentRow(task),
          feeLabel: `¥${formatCents(task.deliveryFeeCents)}`,
          statusText: TASK_STATUS_LABELS[task.status] ?? task.status,
        })),
        todayCompleted: today.count,
        todayFeeLabel: today.feeLabel,
      });
    } catch (error) {
      this.setData({
        error: error instanceof Error ? error.message : "加载历史任务失败",
      });
    } finally {
      this.setData({ historyLoading: false });
    }
  },

  switchTab(event) {
    const tab = event.currentTarget.dataset.tab as WorkbenchTab | undefined;

    if (tab === undefined || tab === this.data.tab) {
      return;
    }

    this.setData({ tab });
    void this.loadTab(tab);
  },

  async toggleOnline(event) {
    const session = getValidSession();

    if (session === null || this.data.toggling) {
      return;
    }

    const online = event.detail.value;
    this.setData({ toggling: true, error: "" });

    try {
      const profile = await setCourierAvailability(session.token, online);
      this.setData({
        profile,
        online: profile.availabilityStatus === "online",
      });
      wx.showToast({
        title: online ? "已上线" : "已下线",
        icon: "success",
      });

      if (this.data.tab === "pool") {
        await this.loadPool();
      }
    } catch (error) {
      this.setData({
        error: error instanceof Error ? error.message : "切换在线状态失败",
        online: !online,
      });
    } finally {
      this.setData({ toggling: false });
    }
  },

  async apply() {
    wx.navigateTo({ url: "/courier/apply/index" });
  },

  async acceptPoolTask(event) {
    const taskId = event.currentTarget.dataset.id as string | undefined;
    const session = getValidSession();

    if (taskId === undefined || session === null || this.data.actingId) {
      return;
    }

    this.setData({ actingId: taskId, error: "" });

    try {
      await acceptTask(session.token, taskId);
      wx.showToast({ title: "接单成功", icon: "success" });
      this.setData({ tab: "current" });
      await this.loadCurrent();
      await this.loadPool();
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 0) {
        await this.loadPool();
        await this.loadCurrent();
        wx.showToast({ title: "网络波动，已刷新状态", icon: "none" });
        this.setData({ error: "" });
      } else {
        this.setData({
          error: error instanceof Error ? error.message : "接单失败",
        });
      }
    } finally {
      this.setData({ actingId: "" });
    }
  },

  async pickup(event) {
    await this.runTaskAction(event, pickupTask, "已取餐");
  },

  async start(event) {
    await this.runTaskAction(event, startTask, "开始配送");
  },

  async complete(event) {
    await this.runTaskAction(event, completeTask, "已送达");
  },

  async issue(event) {
    const taskId = event.currentTarget.dataset.id as string | undefined;
    const session = getValidSession();

    if (taskId === undefined || session === null || this.data.actingId) {
      return;
    }

    const description = await new Promise<string | null>((resolve) => {
      wx.showModal({
        title: "上报异常",
        editable: true,
        placeholderText: "例如：联系不上用户 / 无法进入楼栋",
        success: (result) =>
          resolve(result.confirm ? (result.content ?? "") : null),
        fail: () => resolve(null),
      });
    });

    if (description === null || description.trim().length === 0) {
      return;
    }

    this.setData({ actingId: taskId, error: "" });

    try {
      await reportTaskIssue(
        session.token,
        taskId,
        "delivery_blocked",
        description.trim(),
      );
      wx.showToast({ title: "已上报", icon: "success" });
      await this.loadCurrent();
    } catch (error) {
      this.setData({
        error: error instanceof Error ? error.message : "上报失败",
      });
    } finally {
      this.setData({ actingId: "" });
    }
  },

  async runTaskAction(event, action, successText) {
    const taskId = event.currentTarget.dataset.id as string | undefined;
    const session = getValidSession();

    if (taskId === undefined || session === null || this.data.actingId) {
      return;
    }

    this.setData({ actingId: taskId, error: "" });

    try {
      await action(session.token, taskId);
      wx.showToast({ title: successText, icon: "success" });
      await this.loadCurrent();
      await this.loadHistory();
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 0) {
        // 超时或响应丢失时服务端可能已生效，刷新任务状态再让用户确认。
        await this.loadCurrent();
        await this.loadHistory();
        wx.showToast({ title: "网络波动，已刷新状态", icon: "none" });
        this.setData({ error: "" });
      } else {
        this.setData({
          error: error instanceof Error ? error.message : "操作失败",
        });
      }
    } finally {
      this.setData({ actingId: "" });
    }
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

import { fetchAccountRoles } from "../../api/account";
import { ensureSessionRole, loginWithWechat } from "../../api/auth";
import { fetchBootstrap } from "../../api/bootstrap";
import { ApiError } from "../../utils/request";

type LoginIntent = "customer" | "merchant" | "courier";

interface LoginData {
  mode: "guide" | "silent";
  redirect: string;
  loading: boolean;
  pendingIntent: string;
  agreementVersion: string;
  campusName: string;
  zoneName: string;
  error: string;
}

interface LoginCustom {
  loadBootstrap(): Promise<void>;
  loginAs(event: WechatMiniprogram.TouchEvent): Promise<void>;
  handleLogin(): Promise<void>;
  runLogin(intent: LoginIntent | null): Promise<void>;
  finish(): void;
  routeTo(path: string): void;
  fail(error: unknown): void;
}

const TAB_PAGES = [
  "/pages/home/index",
  "/pages/orders/index",
  "/pages/profile/index",
];

Page<LoginData, LoginCustom>({
  data: {
    mode: "guide",
    redirect: "",
    loading: false,
    pendingIntent: "",
    agreementVersion: "",
    campusName: "",
    zoneName: "",
    error: "",
  },

  onLoad(options) {
    this.setData({
      mode: options.mode === "silent" ? "silent" : "guide",
      redirect:
        typeof options.redirect === "string"
          ? decodeURIComponent(options.redirect)
          : "",
    });
    void this.loadBootstrap();
  },

  async loadBootstrap() {
    try {
      const bootstrap = await fetchBootstrap();

      this.setData({
        campusName: bootstrap.campus?.name ?? "",
        zoneName: bootstrap.zone?.name ?? "",
        agreementVersion: bootstrap.agreementVersions.user ?? "",
      });
    } catch (error) {
      this.setData({
        error: error instanceof Error ? error.message : "初始化失败",
      });
    }
  },

  async loginAs(event) {
    const intent = event.currentTarget.dataset.intent as
      | LoginIntent
      | undefined;

    if (intent === undefined) {
      return;
    }

    await this.runLogin(intent);
  },

  async handleLogin() {
    await this.runLogin(null);
  },

  async runLogin(intent) {
    if (this.data.loading) {
      return;
    }

    this.setData({
      loading: true,
      pendingIntent: intent ?? "silent",
      error: "",
    });

    try {
      const session = await loginWithWechat();
      const app = getApp<IAppOption>();

      app.globalData.session = session;

      if (intent === null || intent === "customer") {
        this.finish();
        return;
      }

      const roles = await fetchAccountRoles(session.token);

      if (intent === "merchant") {
        if (roles.merchant === null || roles.merchant.status !== "active") {
          wx.reLaunch({ url: "/pages/merchant-apply/index" });
          return;
        }

        const merchantSession = await ensureSessionRole("merchant");

        if (merchantSession === null) {
          wx.showToast({ title: "账号尚未开通商家角色", icon: "none" });
          return;
        }

        app.globalData.session = merchantSession;
        wx.reLaunch({ url: "/merchant/workbench/index" });
        return;
      }

      if (roles.courier === null || roles.courier.status !== "approved") {
        wx.reLaunch({ url: "/courier/workbench/index" });
        return;
      }

      const courierSession = await ensureSessionRole("courier");

      if (courierSession === null) {
        wx.reLaunch({ url: "/courier/workbench/index" });
        return;
      }

      app.globalData.session = courierSession;
      wx.reLaunch({ url: "/courier/workbench/index" });
    } catch (error) {
      this.fail(error);
    } finally {
      this.setData({ loading: false, pendingIntent: "" });
    }
  },

  finish() {
    // 优先回到触发登录的页面，避免清空页面栈。
    if (getCurrentPages().length > 1) {
      wx.navigateBack({ delta: 1 });
      return;
    }

    if (this.data.redirect.length > 0) {
      this.routeTo(this.data.redirect);
      return;
    }

    wx.reLaunch({ url: "/pages/home/index" });
  },

  routeTo(path) {
    if (TAB_PAGES.includes(path)) {
      wx.switchTab({ url: path });
      return;
    }

    wx.reLaunch({ url: path });
  },

  fail(error) {
    if (
      error instanceof ApiError &&
      error.code === "AGREEMENT_VERSION_INVALID"
    ) {
      this.setData({
        error: "协议版本已更新，请重新进入小程序后再登录",
      });
      return;
    }

    this.setData({
      error: error instanceof Error ? error.message : "登录失败，请重试",
    });
  },
});

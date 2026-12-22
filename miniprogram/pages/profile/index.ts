import { fetchAccountRoles } from "../../api/account";
import { ensureSessionRole, logout } from "../../api/auth";
import { ApiError } from "../../utils/request";
import { clearSession, getValidSession } from "../../utils/session";

interface RoleEntry {
  actionText: string;
  hint: string;
}

interface ProfileData {
  loading: boolean;
  loggedIn: boolean;
  displayName: string;
  initial: string;
  activeRoleText: string;
  isCustomer: boolean;
  error: string;
  merchant: RoleEntry;
  courier: RoleEntry;
}

interface ProfileCustom {
  loadProfile(): Promise<void>;
  retryLoad(): Promise<void>;
  goLogin(): void;
  goAddresses(): void;
  goOrders(): void;
  joinMerchant(): Promise<void>;
  enterMerchant(): Promise<void>;
  handleMerchant(): Promise<void>;
  enterCourier(): Promise<void>;
  handleCourier(): Promise<void>;
  backToCustomer(): Promise<void>;
  confirmLogout(): void;
  doLogout(): Promise<void>;
}

const ROLE_LABELS: Record<string, string> = {
  customer: "学生",
  merchant: "商家",
  courier: "配送员",
  admin: "管理员",
};

function merchantEntry(status: string | null): RoleEntry {
  switch (status) {
    case null:
      return {
        actionText: "我要开店",
        hint: "提交店铺信息，审核通过后即可经营。",
      };
    case "active":
      return {
        actionText: "进入商家中心",
        hint: "管理菜单、接单出餐和库存。",
      };
    case "pending":
      return {
        actionText: "审核中",
        hint: "入驻申请已提交，正在等待平台审核。",
      };
    case "rejected":
      return {
        actionText: "审核未通过",
        hint: "请联系平台管理员补充资质资料。",
      };
    case "suspended":
      return {
        actionText: "账号已暂停",
        hint: "店铺已被暂停，请联系平台管理员。",
      };
    default:
      return {
        actionText: "店铺已关闭",
        hint: "如需恢复经营，请联系平台管理员。",
      };
  }
}

function courierEntry(status: string | null): RoleEntry {
  switch (status) {
    case null:
      return {
        actionText: "申请成为配送员",
        hint: "接单取餐，赚取配送报酬。",
      };
    case "approved":
      return {
        actionText: "开始接单",
        hint: "查看任务池、取餐并确认送达。",
      };
    case "pending":
      return {
        actionText: "审核中",
        hint: "资格审核中，通过后即可接单。",
      };
    case "rejected":
      return {
        actionText: "审核未通过",
        hint: "请联系平台管理员补充资料。",
      };
    default:
      return {
        actionText: "账号已暂停",
        hint: "配送资格已暂停，请联系平台管理员。",
      };
  }
}

Page<ProfileData, ProfileCustom>({
  data: {
    loading: true,
    loggedIn: false,
    displayName: "",
    initial: "",
    activeRoleText: "",
    isCustomer: true,
    error: "",
    merchant: merchantEntry(null),
    courier: courierEntry(null),
  },

  onShow() {
    void this.loadProfile();
  },

  async loadProfile() {
    const session = getValidSession();

    if (session === null) {
      this.setData({
        loading: false,
        loggedIn: false,
        displayName: "",
        initial: "",
        activeRoleText: "",
        isCustomer: true,
        merchant: merchantEntry(null),
        courier: courierEntry(null),
      });
      return;
    }

    this.setData({ loading: true, loggedIn: true, error: "" });

    try {
      const roles = await fetchAccountRoles(session.token);
      const displayName = session.user.displayName ?? "微信用户";

      this.setData({
        displayName,
        initial: displayName.slice(0, 1),
        activeRoleText: ROLE_LABELS[roles.activeRole] ?? roles.activeRole,
        isCustomer: roles.activeRole === "customer",
        merchant: merchantEntry(roles.merchant?.status ?? null),
        courier: courierEntry(roles.courier?.status ?? null),
      });
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 401) {
        clearSession();
        this.setData({ loggedIn: false });
        return;
      }

      this.setData({
        error: error instanceof Error ? error.message : "加载账号信息失败",
      });
    } finally {
      this.setData({ loading: false });
    }
  },

  async retryLoad() {
    await this.loadProfile();
  },

  goLogin() {
    wx.navigateTo({ url: "/pages/login/login" });
  },

  goAddresses() {
    wx.navigateTo({ url: "/pages/address/list/index" });
  },

  goOrders() {
    wx.switchTab({ url: "/pages/orders/index" });
  },

  async joinMerchant() {
    wx.navigateTo({ url: "/pages/merchant-apply/index" });
  },

  async enterMerchant() {
    const session = await ensureSessionRole("merchant");

    if (session === null) {
      wx.showToast({ title: "账号尚未开通商家角色", icon: "none" });
      return;
    }

    wx.reLaunch({ url: "/merchant/workbench/index" });
  },

  async handleMerchant() {
    if (this.data.merchant.actionText === "进入商家中心") {
      await this.enterMerchant();
      return;
    }

    await this.joinMerchant();
  },

  async enterCourier() {
    wx.reLaunch({ url: "/courier/workbench/index" });
  },

  async handleCourier() {
    await this.enterCourier();
  },

  async backToCustomer() {
    const session = await ensureSessionRole("customer");

    if (session === null) {
      wx.showToast({ title: "账号暂无学生角色", icon: "none" });
      return;
    }

    wx.switchTab({ url: "/pages/home/index" });
  },

  confirmLogout() {
    wx.showModal({
      title: "退出登录",
      content: "确定退出当前账号吗？",
      confirmText: "退出",
      confirmColor: "#b42318",
      success: (result) => {
        if (result.confirm) {
          void this.doLogout();
        }
      },
    });
  },

  async doLogout() {
    await logout();
    this.setData({
      loggedIn: false,
      displayName: "",
      initial: "",
      activeRoleText: "",
    });
    wx.reLaunch({ url: "/pages/home/index" });
  },
});

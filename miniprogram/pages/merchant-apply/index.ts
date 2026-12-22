import {
  applyMerchant,
  fetchMerchantApplication,
  type MerchantSummary,
} from "../../api/merchants";
import { ApiError } from "../../utils/request";
import { clearSession, getValidSession } from "../../utils/session";

interface MerchantApplyData {
  loading: boolean;
  submitting: boolean;
  error: string;
  merchant: MerchantSummary | null;
  statusText: string;
  name: string;
  description: string;
  contactPhone: string;
}

interface InputEvent {
  detail: { value: string };
}

interface MerchantApplyCustom {
  loadApplication(): Promise<void>;
  onNameInput(event: InputEvent): void;
  onDescriptionInput(event: InputEvent): void;
  onPhoneInput(event: InputEvent): void;
  submit(): Promise<void>;
  goLogin(): void;
  goWorkbench(): void;
}

function statusLabel(status: string): string {
  switch (status) {
    case "pending":
      return "审核中";
    case "active":
      return "已通过审核";
    case "rejected":
      return "审核未通过";
    case "suspended":
      return "已暂停";
    default:
      return status;
  }
}

Page<MerchantApplyData, MerchantApplyCustom>({
  data: {
    loading: true,
    submitting: false,
    error: "",
    merchant: null,
    statusText: "",
    name: "",
    description: "",
    contactPhone: "",
  },

  onShow() {
    void this.loadApplication();
  },

  async loadApplication() {
    const session = getValidSession();

    if (session === null) {
      this.goLogin();
      return;
    }

    this.setData({ loading: true, error: "" });

    try {
      const merchant = await fetchMerchantApplication(session.token);

      this.setData({
        merchant,
        statusText: merchant === null ? "" : statusLabel(merchant.status),
      });
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 401) {
        clearSession();
        this.goLogin();
        return;
      }

      this.setData({
        error: error instanceof Error ? error.message : "加载申请失败",
      });
    } finally {
      this.setData({ loading: false });
    }
  },

  onNameInput(event) {
    this.setData({ name: event.detail.value });
  },

  onDescriptionInput(event) {
    this.setData({ description: event.detail.value });
  },

  onPhoneInput(event) {
    this.setData({ contactPhone: event.detail.value });
  },

  async submit() {
    if (this.data.submitting) {
      return;
    }

    const session = getValidSession();

    if (session === null) {
      this.goLogin();
      return;
    }

    const name = this.data.name.trim();
    const contactPhone = this.data.contactPhone.trim();

    if (name.length === 0) {
      this.setData({ error: "请填写店铺名称" });
      return;
    }

    if (!/^1[3-9]\d{9}$/.test(contactPhone)) {
      this.setData({ error: "请填写正确的 11 位手机号" });
      return;
    }

    this.setData({ submitting: true, error: "" });

    try {
      const merchant = await applyMerchant(session.token, {
        name,
        description: this.data.description.trim(),
        contactPhone,
      });

      this.setData({
        merchant,
        statusText: statusLabel(merchant.status),
        name: "",
        description: "",
        contactPhone: "",
      });
      wx.showToast({ title: "申请已提交", icon: "success" });
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 401) {
        clearSession();
        this.goLogin();
        return;
      }

      if (
        error instanceof ApiError &&
        error.code === "MERCHANT_APPLICATION_EXISTS"
      ) {
        await this.loadApplication();
        return;
      }

      this.setData({
        error: error instanceof Error ? error.message : "提交失败",
      });
    } finally {
      this.setData({ submitting: false });
    }
  },

  goLogin() {
    wx.navigateTo({ url: "/pages/login/login" });
  },

  goWorkbench() {
    wx.reLaunch({ url: "/merchant/workbench/index" });
  },
});

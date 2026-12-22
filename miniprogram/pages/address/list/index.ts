import {
  deleteAddress,
  fetchAddresses,
  setDefaultAddress,
  type AddressView,
} from "../../../api/addresses";
import { ApiError } from "../../../utils/request";
import {
  clearSession,
  getValidSession,
} from "../../../utils/session";

interface AddressListData {
  loading: boolean;
  addresses: AddressView[];
  error: string;
}

interface AddressListCustom {
  loadAddresses(): Promise<void>;
  retryLoad(): Promise<void>;
  goLogin(): void;
  addAddress(): void;
  editAddress(event: WechatMiniprogram.TouchEvent): void;
  markDefault(event: WechatMiniprogram.TouchEvent): Promise<void>;
  removeAddress(event: WechatMiniprogram.TouchEvent): Promise<void>;
  removeConfirmed(addressId: string): Promise<void>;
}

Page<AddressListData, AddressListCustom>({
  data: {
    loading: true,
    addresses: [],
    error: "",
  },

  onShow() {
    void this.loadAddresses();
  },

  async loadAddresses() {
    const session = getValidSession();

    if (session === null) {
      this.goLogin();
      return;
    }

    this.setData({ loading: true, error: "" });

    try {
      const addresses = await fetchAddresses(session.token);
      this.setData({ addresses });
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 401) {
        clearSession();
        this.goLogin();
        return;
      }

      this.setData({
        error: error instanceof Error ? error.message : "加载地址失败",
      });
    } finally {
      this.setData({ loading: false });
    }
  },

  async retryLoad() {
    await this.loadAddresses();
  },

  goLogin() {
    wx.navigateTo({ url: "/pages/login/login" });
  },

  addAddress() {
    wx.navigateTo({ url: "/pages/address/edit/index" });
  },

  editAddress(event) {
    const addressId = event.currentTarget.dataset.id as string | undefined;

    if (addressId === undefined) {
      return;
    }

    wx.navigateTo({
      url: `/pages/address/edit/index?id=${addressId}`,
    });
  },

  async markDefault(event) {
    const session = getValidSession();
    const addressId = event.currentTarget.dataset.id as string | undefined;

    if (session === null || addressId === undefined) {
      return;
    }

    try {
      await setDefaultAddress(session.token, addressId);
      await this.loadAddresses();
    } catch (error) {
      this.setData({
        error: error instanceof Error ? error.message : "设置默认地址失败",
      });
    }
  },

  async removeAddress(event) {
    const addressId = event.currentTarget.dataset.id as string | undefined;

    if (addressId === undefined) {
      return;
    }

    wx.showModal({
      title: "删除地址",
      content: "删除后不会影响历史订单，确定删除吗？",
      confirmText: "删除",
      confirmColor: "#b42318",
      success: (result) => {
        if (result.confirm) {
          void this.removeConfirmed(addressId);
        }
      },
    });
  },

  async removeConfirmed(addressId) {
    const session = getValidSession();

    if (session === null) {
      return;
    }

    try {
      await deleteAddress(session.token, addressId);
      await this.loadAddresses();
    } catch (error) {
      this.setData({
        error: error instanceof Error ? error.message : "删除地址失败",
      });
    }
  },
});

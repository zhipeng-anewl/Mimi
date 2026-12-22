import { fetchAddresses, type AddressView } from "../../api/addresses";
import { ensureSessionRole } from "../../api/auth";
import { fetchBootstrap } from "../../api/bootstrap";
import {
  fetchMerchants,
  type MerchantSummary,
} from "../../api/merchants";
import {
  merchantInitial,
  merchantMetaLine,
} from "../../utils/merchant";
import { ApiError } from "../../utils/request";
import {
  clearSession,
  getValidSession,
  type StoredUserSession,
} from "../../utils/session";

interface MerchantRow extends MerchantSummary {
  initial: string;
  metaLine: string;
}

interface HomeData {
  loading: boolean;
  loggedIn: boolean;
  campusName: string;
  zoneName: string;
  displayName: string;
  defaultAddress: AddressView | null;
  addressCount: number;
  merchants: MerchantRow[];
  merchantsLoading: boolean;
  merchantError: string;
  error: string;
}

interface HomeCustom {
  loadPage(): Promise<void>;
  loadMerchants(): Promise<void>;
  reload(): void;
  goLogin(): void;
  goAddresses(): void;
  goAddAddress(): void;
  goOrders(): void;
  openMerchant(event: WechatMiniprogram.TouchEvent): void;
}

Page<HomeData, HomeCustom>({
  data: {
    loading: true,
    loggedIn: false,
    campusName: "",
    zoneName: "",
    displayName: "",
    defaultAddress: null,
    addressCount: 0,
    merchants: [],
    merchantsLoading: true,
    merchantError: "",
    error: "",
  },

  onShow() {
    void this.loadPage();
  },

  async onPullDownRefresh() {
    await this.loadPage();
    wx.stopPullDownRefresh();
  },

  async loadPage() {
    this.setData({ loading: true, error: "" });
    await this.loadMerchants();

    try {
      const bootstrap = await fetchBootstrap();
      let session: StoredUserSession | null = getValidSession();

      if (session !== null && session.activeRole !== "customer") {
        try {
          session = await ensureSessionRole("customer");
        } catch {
          // 保留本地会话，地址接口会再次提示权限问题。
        }
      }

      this.setData({
        campusName: bootstrap.campus?.name ?? "校区未配置",
        zoneName: bootstrap.zone?.name ?? "宿舍区未配置",
        loggedIn: session !== null,
        displayName:
          session?.user.displayName ?? (session === null ? "" : "微信用户"),
      });

      if (session === null) {
        this.setData({ defaultAddress: null, addressCount: 0 });
        return;
      }

      const addresses = await fetchAddresses(session.token);
      const defaultAddress =
        addresses.find((address) => address.isDefault) ?? null;

      this.setData({
        defaultAddress,
        addressCount: addresses.length,
      });
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 401) {
        clearSession();
        this.setData({ loggedIn: false });
      } else {
        this.setData({
          error: error instanceof Error ? error.message : "加载失败，请重试",
        });
      }
    } finally {
      this.setData({ loading: false });
    }
  },

  async loadMerchants() {
    this.setData({ merchantsLoading: true, merchantError: "" });

    try {
      const merchants = await fetchMerchants();
      this.setData({
        merchants: merchants.map((merchant) => ({
          ...merchant,
          initial: merchantInitial(merchant.name),
          metaLine: merchantMetaLine(merchant),
        })),
      });
    } catch (error) {
      this.setData({
        merchantError: error instanceof Error ? error.message : "加载商家失败",
      });
    } finally {
      this.setData({ merchantsLoading: false });
    }
  },

  reload() {
    void this.loadPage();
  },

  goLogin() {
    wx.navigateTo({ url: "/pages/login/login" });
  },

  goAddresses() {
    wx.navigateTo({ url: "/pages/address/list/index" });
  },

  goAddAddress() {
    wx.navigateTo({ url: "/pages/address/edit/index" });
  },

  goOrders() {
    wx.switchTab({ url: "/pages/orders/index" });
  },

  openMerchant(event) {
    const merchantId = event.currentTarget.dataset.id as string | undefined;

    if (merchantId === undefined) {
      return;
    }

    wx.navigateTo({ url: `/pages/store/index?id=${merchantId}` });
  },
});

import { fetchAddresses, type AddressView } from "../../api/addresses";
import { ensureSessionRole } from "../../api/auth";
import {
  createOrder,
  previewOrder,
  type OrderPreview,
} from "../../api/orders";
import { ApiError } from "../../utils/request";
import {
  clearCart,
  getCart,
  removeCartItem,
  updateCartQuantity,
  type CartItem,
  type StoredCart,
} from "../../utils/cart";
import { formatCents } from "../../utils/money";
import {
  clearSession,
  getValidSession,
} from "../../utils/session";

interface InputEvent {
  detail: {
    value: string;
  };
}

interface CartItemDisplay extends CartItem {
  priceLabel: string;
  lineTotalLabel: string;
}

interface CartData {
  loading: boolean;
  previewLoading: boolean;
  submitting: boolean;
  error: string;
  cart: StoredCart | null;
  items: CartItemDisplay[];
  addresses: AddressView[];
  selectedAddressId: string;
  addressLabel: string;
  deliveryMethod: "downstairs" | "door";
  deliveryMethods: ("downstairs" | "door")[];
  canDownstairs: boolean;
  canDoor: boolean;
  preview: OrderPreview | null;
  remark: string;
  checkoutKey: string;
  totalLabel: string;
  subtotalLabel: string;
  packFeeLabel: string;
  deliveryFeeLabel: string;
  itemCount: number;
}

interface CartCustom {
  loadPage(): Promise<void>;
  retryLoad(): Promise<void>;
  refreshPreview(): Promise<void>;
  selectAddress(): void;
  selectDeliveryMethod(): void;
  changeQuantity(event: WechatMiniprogram.TouchEvent): void;
  removeItem(event: WechatMiniprogram.TouchEvent): void;
  onRemarkInput(event: InputEvent): void;
  submitOrder(): Promise<void>;
  goAddresses(): void;
  goHome(): void;
  goLogin(): void;
}

function addressLabel(address: AddressView): string {
  return `${address.buildingName} ${address.floor}层 ${address.room} · ${address.contactName}`;
}

function toDisplayItems(cart: StoredCart | null): CartItemDisplay[] {
  return (
    cart?.items.map((item) => ({
      ...item,
      priceLabel: `¥${formatCents(item.priceCents)}`,
      lineTotalLabel: `¥${formatCents(item.priceCents * item.quantity)}`,
    })) ?? []
  );
}

function countItems(items: CartItemDisplay[]): number {
  return items.reduce((sum, item) => sum + item.quantity, 0);
}

function createCheckoutKey(): string {
  return `cart-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

Page<CartData, CartCustom>({
  data: {
    loading: true,
    previewLoading: false,
    submitting: false,
    error: "",
    cart: null,
    items: [],
    addresses: [],
    selectedAddressId: "",
    addressLabel: "",
    deliveryMethod: "downstairs",
    deliveryMethods: ["downstairs", "door"],
    canDownstairs: true,
    canDoor: true,
    preview: null,
    remark: "",
    checkoutKey: "",
    totalLabel: "",
    subtotalLabel: "",
    packFeeLabel: "",
    deliveryFeeLabel: "",
    itemCount: 0,
  },

  onShow() {
    void this.loadPage();
  },

  async loadPage() {
    const session = await ensureSessionRole("customer");

    if (session === null) {
      this.goLogin();
      return;
    }

    const cart = getCart();

    if (cart === null) {
      this.setData({
        loading: false,
        cart: null,
        items: [],
        itemCount: 0,
        preview: null,
        totalLabel: "",
        error: "",
      });
      return;
    }

    const displayItems = toDisplayItems(cart);

    this.setData({
      loading: true,
      error: "",
      cart,
      items: displayItems,
      itemCount: countItems(displayItems),
    });

    try {
      const addresses = await fetchAddresses(session.token);
      const selected =
        addresses.find((address) => address.id === this.data.selectedAddressId) ??
        addresses.find((address) => address.isDefault) ??
        addresses[0] ??
        null;

      this.setData({
        addresses,
        selectedAddressId: selected?.id ?? "",
        addressLabel: selected === null ? "" : addressLabel(selected),
      });

      if (selected !== null) {
        await this.refreshPreview();
      }
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 401) {
        clearSession();
        this.goLogin();
        return;
      }
      this.setData({
        error: error instanceof Error ? error.message : "加载结算信息失败",
      });
    } finally {
      this.setData({ loading: false });
    }
  },

  async retryLoad() {
    await this.loadPage();
  },

  async refreshPreview() {
    const cart = this.data.cart;
    const session = getValidSession();

    if (
      cart === null ||
      session === null ||
      this.data.selectedAddressId.length === 0
    ) {
      this.setData({ preview: null, totalLabel: "" });
      return;
    }

    this.setData({ previewLoading: true, error: "" });

    try {
      const preview = await previewOrder(session.token, {
        merchantId: cart.merchantId,
        addressId: this.data.selectedAddressId,
        deliveryMethod: this.data.deliveryMethod,
        items: cart.items.map((item) => ({
          skuId: item.skuId,
          quantity: item.quantity,
        })),
        remark: this.data.remark,
      });

      if (
        !preview.deliveryMethods.includes(this.data.deliveryMethod) &&
        preview.deliveryMethods.length > 0
      ) {
        this.setData({
          deliveryMethod: preview.deliveryMethods[0],
          deliveryMethods: preview.deliveryMethods,
          canDownstairs: preview.deliveryMethods.includes("downstairs"),
          canDoor: preview.deliveryMethods.includes("door"),
        });
        await this.refreshPreview();
        return;
      }

      this.setData({
        preview,
        totalLabel: `¥${formatCents(preview.totalCents)}`,
        subtotalLabel: `¥${formatCents(preview.subtotalCents)}`,
        packFeeLabel: `¥${formatCents(preview.packFeeCents)}`,
        deliveryFeeLabel: `¥${formatCents(preview.deliveryFeeCents)}`,
        deliveryMethods: preview.deliveryMethods,
        canDownstairs: preview.deliveryMethods.includes("downstairs"),
        canDoor: preview.deliveryMethods.includes("door"),
        addressLabel: `${preview.address.buildingName} ${preview.address.floor}层 ${preview.address.room} · ${preview.address.contactName}`,
      });
    } catch (error) {
      this.setData({
        preview: null,
        totalLabel: "",
        error: error instanceof Error ? error.message : "无法计算订单金额",
      });
    } finally {
      this.setData({ previewLoading: false });
    }
  },

  selectAddress() {
    if (this.data.addresses.length === 0) {
      this.goAddresses();
      return;
    }

    wx.showActionSheet({
      itemList: this.data.addresses.map(addressLabel),
      success: (result) => {
        const address = this.data.addresses[result.tapIndex];

        if (address !== undefined) {
          this.setData({
            selectedAddressId: address.id,
            addressLabel: addressLabel(address),
          });
          void this.refreshPreview();
        }
      },
    });
  },

  selectDeliveryMethod() {
    const methods = this.data.deliveryMethods;

    if (methods.length === 0) {
      return;
    }

    if (methods.length === 1) {
      wx.showToast({ title: "当前地址仅支持这一种配送方式", icon: "none" });
      return;
    }

    wx.showActionSheet({
      itemList: methods.map((method) =>
        method === "door" ? "配送至门口" : "配送至楼下",
      ),
      success: (result) => {
        const method = methods[result.tapIndex];

        if (method === undefined) {
          return;
        }

        this.setData({ deliveryMethod: method });
        void this.refreshPreview();
      },
    });
  },

  changeQuantity(event) {
    const skuId = event.currentTarget.dataset.skuId as string | undefined;
    const delta = Number(event.currentTarget.dataset.delta);

    if (skuId === undefined || !Number.isFinite(delta)) {
      return;
    }

    const item = this.data.cart?.items.find(
      (candidate) => candidate.skuId === skuId,
    );

    if (item === undefined) {
      return;
    }

    const cart = updateCartQuantity(skuId, item.quantity + delta);
    const displayItems = toDisplayItems(cart);

    this.setData({
      cart,
      items: displayItems,
      itemCount: countItems(displayItems),
    });

    if (cart === null) {
      this.setData({ preview: null, totalLabel: "" });
      return;
    }

    void this.refreshPreview();
  },

  removeItem(event) {
    const skuId = event.currentTarget.dataset.skuId as string | undefined;

    if (skuId === undefined) {
      return;
    }

    const cart = removeCartItem(skuId);
    const displayItems = toDisplayItems(cart);

    this.setData({
      cart,
      items: displayItems,
      itemCount: countItems(displayItems),
      preview: null,
      totalLabel: "",
    });

    if (cart !== null) {
      void this.refreshPreview();
    }
  },

  onRemarkInput(event) {
    this.setData({ remark: event.detail.value });
  },

  async submitOrder() {
    if (this.data.submitting || this.data.preview === null) {
      return;
    }

    const session = getValidSession();
    const cart = this.data.cart;

    if (session === null || cart === null) {
      this.goLogin();
      return;
    }

    const checkoutKey =
      this.data.checkoutKey.length > 0
        ? this.data.checkoutKey
        : createCheckoutKey();

    this.setData({ submitting: true, checkoutKey, error: "" });

    try {
      const order = await createOrder(
        session.token,
        {
          merchantId: cart.merchantId,
          addressId: this.data.selectedAddressId,
          deliveryMethod: this.data.deliveryMethod,
          items: cart.items.map((item) => ({
            skuId: item.skuId,
            quantity: item.quantity,
          })),
          remark: this.data.remark.trim(),
        },
        checkoutKey,
      );

      clearCart();
      wx.redirectTo({
        url: `/pages/order/detail/index?id=${order.id}`,
      });
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 401) {
        clearSession();
        this.goLogin();
        return;
      }

      this.setData({
        error: error instanceof Error ? error.message : "提交订单失败",
      });
    } finally {
      this.setData({ submitting: false });
    }
  },

  goAddresses() {
    wx.navigateTo({ url: "/pages/address/list/index" });
  },

  goHome() {
    wx.switchTab({ url: "/pages/home/index" });
  },

  goLogin() {
    wx.navigateTo({
      url: `/pages/login/login?mode=silent&redirect=${encodeURIComponent(
        "/pages/cart/index",
      )}`,
    });
  },
});

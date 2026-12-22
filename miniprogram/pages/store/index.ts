import {
  fetchStorefront,
  type MerchantSummary,
  type ProductView,
} from "../../api/merchants";
import {
  addCartItem,
  cartItemCount,
  cartSubtotal,
  getCart,
  type StoredCart,
} from "../../utils/cart";
import { merchantMetaLine } from "../../utils/merchant";
import { ApiError } from "../../utils/request";
import { formatCents } from "../../utils/money";

interface StoreSkuView {
  id: string;
  name: string;
  priceCents: number;
  priceLabel: string;
  stockLabel: string;
  soldOut: boolean;
  unlimitedStock: boolean;
  availableQuantity: number | null;
}

interface StoreProductView {
  id: string;
  name: string;
  description: string;
  skus: StoreSkuView[];
}

interface StoreData {
  loading: boolean;
  error: string;
  merchantId: string;
  merchant: MerchantSummary | null;
  metaLine: string;
  products: StoreProductView[];
  cartCount: number;
  cartTotalLabel: string;
}

interface StoreCustom {
  loadStore(merchantId: string): Promise<void>;
  retryLoad(): Promise<void>;
  onAddSku(event: WechatMiniprogram.TouchEvent): void;
  goCart(): void;
}

function toSkuView(sku: ProductView["skus"][number]): StoreSkuView {
  let stockLabel = "售罄";

  if (!sku.soldOut) {
    stockLabel = sku.unlimitedStock
      ? "不限量"
      : `剩 ${sku.availableQuantity ?? 0} 份`;
  }

  return {
    id: sku.id,
    name: sku.name,
    priceCents: sku.priceCents,
    priceLabel: `¥${formatCents(sku.priceCents)}`,
    stockLabel,
    soldOut: sku.soldOut,
    unlimitedStock: sku.unlimitedStock,
    availableQuantity: sku.availableQuantity,
  };
}

function toProductView(product: ProductView): StoreProductView {
  return {
    id: product.id,
    name: product.name,
    description: product.description,
    skus: product.skus.map(toSkuView),
  };
}

function cartState(cart: StoredCart | null): {
  cartCount: number;
  cartTotalLabel: string;
} {
  return {
    cartCount: cartItemCount(cart),
    cartTotalLabel: `¥${formatCents(cartSubtotal(cart))}`,
  };
}

Page<StoreData, StoreCustom>({
  data: {
    loading: true,
    error: "",
    merchantId: "",
    merchant: null,
    metaLine: "",
    products: [],
    cartCount: cartItemCount(getCart()),
    cartTotalLabel: `¥${formatCents(cartSubtotal(getCart()))}`,
  },

  onShow() {
    this.setData(cartState(getCart()));
  },

  onLoad(options) {
    const merchantId = options.id ?? "";

    if (merchantId.length === 0) {
      this.setData({ loading: false, error: "缺少商家编号" });
      return;
    }

    this.setData({ merchantId });
    void this.loadStore(merchantId);
  },

  async loadStore(merchantId) {
    this.setData({ loading: true, error: "" });

    try {
      const result = await fetchStorefront(merchantId);

      this.setData({
        merchant: result.merchant,
        metaLine: merchantMetaLine(result.merchant),
        products: result.products.map(toProductView),
      });
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 404) {
        this.setData({ error: "商家不存在或暂未营业" });
      } else {
        this.setData({
          error: error instanceof Error ? error.message : "加载店铺失败",
        });
      }
    } finally {
      this.setData({ loading: false });
    }
  },

  async retryLoad() {
    if (this.data.merchantId.length > 0) {
      await this.loadStore(this.data.merchantId);
    }
  },

  onAddSku(event) {
    const merchant = this.data.merchant;
    const productIndex = Number(event.currentTarget.dataset.productIndex);
    const skuIndex = Number(event.currentTarget.dataset.skuIndex);
    const product = this.data.products[productIndex];
    const sku = product?.skus[skuIndex];

    if (merchant === null || product === undefined || sku === undefined) {
      return;
    }

    if (sku.soldOut) {
      wx.showToast({ title: "该规格已售罄", icon: "none" });
      return;
    }

    const item = {
      skuId: sku.id,
      productId: product.id,
      productName: product.name,
      skuName: sku.name,
      priceCents: sku.priceCents,
      unlimitedStock: sku.unlimitedStock,
      availableQuantity: sku.availableQuantity,
    };
    const firstAttempt = addCartItem(
      { id: merchant.id, name: merchant.name },
      item,
    );

    if (firstAttempt.requiresReplace) {
      wx.showModal({
        title: "更换商家",
        content: "购物车中已有其他商家的商品，继续会清空原购物车。",
        confirmText: "清空并添加",
        success: (result) => {
          if (!result.confirm) {
            return;
          }

          const replaced = addCartItem(
            { id: merchant.id, name: merchant.name },
            item,
            true,
          );
          this.setData(cartState(replaced.cart));
          wx.showToast({ title: "已加入购物车", icon: "success" });
        },
      });
      return;
    }

    this.setData(cartState(firstAttempt.cart));
    wx.showToast({ title: "已加入购物车", icon: "success" });
  },

  goCart() {
    wx.navigateTo({ url: "/pages/cart/index" });
  },
});

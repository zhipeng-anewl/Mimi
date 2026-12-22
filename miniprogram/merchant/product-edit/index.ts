import { ensureSessionRole } from "../../api/auth";
import {
  fetchMerchantProduct,
  updateMerchantProduct,
  updateMerchantSku,
} from "../../api/merchant";
import { formatCents } from "../../utils/money";
import { ApiError } from "../../utils/request";
import { clearSession, getValidSession } from "../../utils/session";

interface InputEvent {
  detail: { value: string };
}

interface SkuInputEvent {
  detail: { value: string };
  currentTarget: { dataset: { index?: number | string } };
}

interface SkuSwitchEvent {
  detail: { value: boolean };
  currentTarget: { dataset: { index?: number | string } };
}

interface SkuEditRow {
  id: string;
  name: string;
  priceYuan: string;
  stockQuantity: string;
  unlimitedStock: boolean;
  soldOut: boolean;
}

interface ProductEditData {
  loading: boolean;
  saving: boolean;
  error: string;
  productId: string;
  name: string;
  description: string;
  status: string;
  skus: SkuEditRow[];
}

interface ProductEditCustom {
  loadProduct(productId: string): Promise<void>;
  onNameInput(event: InputEvent): void;
  onDescriptionInput(event: InputEvent): void;
  toggleStatus(): void;
  onSkuNameInput(event: SkuInputEvent): void;
  onSkuPriceInput(event: SkuInputEvent): void;
  onSkuStockInput(event: SkuInputEvent): void;
  onSkuUnlimitedChange(event: SkuSwitchEvent): void;
  onSkuSoldOutChange(event: SkuSwitchEvent): void;
  updateSku(index: number, patch: Partial<SkuEditRow>): void;
  save(): Promise<void>;
  goBack(): void;
}

function numericValue(value: string, fallback: number): number {
  const parsed = Number(value);

  return Number.isFinite(parsed) ? parsed : fallback;
}

Page<ProductEditData, ProductEditCustom>({
  data: {
    loading: true,
    saving: false,
    error: "",
    productId: "",
    name: "",
    description: "",
    status: "active",
    skus: [],
  },

  onLoad(options) {
    const productId = options.id ?? "";

    if (productId.length === 0) {
      this.setData({ loading: false, error: "缺少商品编号" });
      return;
    }

    this.setData({ productId });
    void this.loadProduct(productId);
  },

  async loadProduct(productId) {
    const session = await ensureSessionRole("merchant");

    if (session === null) {
      wx.showToast({ title: "没有商家权限", icon: "none" });
      return;
    }

    this.setData({ loading: true, error: "" });

    try {
      const product = await fetchMerchantProduct(session.token, productId);

      this.setData({
        name: product.name,
        description: product.description,
        status: product.status,
        skus: product.skus.map((sku) => ({
          id: sku.id,
          name: sku.name,
          priceYuan: formatCents(sku.priceCents),
          stockQuantity: String(sku.stockQuantity),
          unlimitedStock: sku.unlimitedStock,
          soldOut: sku.soldOut,
        })),
      });
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 401) {
        clearSession();
        return;
      }

      this.setData({
        error: error instanceof Error ? error.message : "加载商品失败",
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

  toggleStatus() {
    this.setData({
      status: this.data.status === "active" ? "hidden" : "active",
    });
  },

  onSkuNameInput(event) {
    this.updateSku(Number(event.currentTarget.dataset.index), {
      name: event.detail.value,
    });
  },

  onSkuPriceInput(event) {
    this.updateSku(Number(event.currentTarget.dataset.index), {
      priceYuan: event.detail.value,
    });
  },

  onSkuStockInput(event) {
    this.updateSku(Number(event.currentTarget.dataset.index), {
      stockQuantity: event.detail.value,
    });
  },

  onSkuUnlimitedChange(event) {
    this.updateSku(Number(event.currentTarget.dataset.index), {
      unlimitedStock: event.detail.value,
    });
  },

  onSkuSoldOutChange(event) {
    this.updateSku(Number(event.currentTarget.dataset.index), {
      soldOut: event.detail.value,
    });
  },

  updateSku(index, patch) {
    if (!Number.isInteger(index) || index < 0) {
      return;
    }

    this.setData({
      skus: this.data.skus.map((sku, skuIndex) =>
        skuIndex === index ? { ...sku, ...patch } : sku,
      ),
    });
  },

  async save() {
    if (this.data.saving) {
      return;
    }

    const session = getValidSession();

    if (session === null) {
      return;
    }

    const name = this.data.name.trim();

    if (name.length === 0) {
      this.setData({ error: "请填写商品名称" });
      return;
    }

    this.setData({ saving: true, error: "" });

    try {
      await updateMerchantProduct(session.token, this.data.productId, {
        name,
        description: this.data.description.trim(),
        status: this.data.status,
      });

      for (const sku of this.data.skus) {
        const price = numericValue(sku.priceYuan, 0);
        const stock = numericValue(sku.stockQuantity, 0);

        if (price < 0 || !Number.isInteger(stock) || stock < 0) {
          throw new Error("请检查 SKU 的价格和库存");
        }

        await updateMerchantSku(session.token, sku.id, {
          name: sku.name.trim(),
          priceCents: Math.round(price * 100),
          stockQuantity: stock,
          unlimitedStock: sku.unlimitedStock,
          status: sku.soldOut ? "sold_out" : "active",
        });
      }

      wx.showToast({ title: "已保存", icon: "success" });
      setTimeout(() => wx.navigateBack({ delta: 1 }), 400);
    } catch (error) {
      this.setData({
        error: error instanceof Error ? error.message : "保存失败",
      });
    } finally {
      this.setData({ saving: false });
    }
  },

  goBack() {
    wx.navigateBack({ delta: 1 });
  },
});

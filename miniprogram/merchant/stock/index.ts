import { ensureSessionRole } from "../../api/auth";
import {
  fetchMerchantProducts,
  updateMerchantSku,
} from "../../api/merchant";
import { formatCents } from "../../utils/money";
import { ApiError } from "../../utils/request";
import { clearSession, getValidSession } from "../../utils/session";

interface StockRow {
  id: string;
  productName: string;
  skuName: string;
  priceLabel: string;
  stockQuantity: string;
  unlimitedStock: boolean;
  soldOut: boolean;
}

interface StockData {
  loading: boolean;
  error: string;
  productId: string;
  rows: StockRow[];
  savingId: string;
}

interface IndexedInputEvent {
  detail: { value: string };
  currentTarget: { dataset: { index?: number | string } };
}

interface IndexedSwitchEvent {
  detail: { value: boolean };
  currentTarget: { dataset: { index?: number | string } };
}

interface StockCustom {
  loadStock(productId?: string): Promise<void>;
  retryLoad(): Promise<void>;
  onStockInput(event: IndexedInputEvent): void;
  onUnlimitedChange(event: IndexedSwitchEvent): void;
  onSoldOutChange(event: IndexedSwitchEvent): void;
  updateRow(index: number, patch: Partial<StockRow>): void;
  saveRow(event: WechatMiniprogram.TouchEvent): Promise<void>;
}

Page<StockData, StockCustom>({
  data: {
    loading: true,
    error: "",
    productId: "",
    rows: [],
    savingId: "",
  },

  onLoad(options) {
    const productId =
      typeof options.id === "string" && options.id.length > 0
        ? options.id
        : "";
    this.setData({ productId });
    void this.loadStock(productId.length > 0 ? productId : undefined);
  },

  async onPullDownRefresh() {
    await this.loadStock(
      this.data.productId.length > 0 ? this.data.productId : undefined,
    );
    wx.stopPullDownRefresh();
  },

  async loadStock(productId) {
    const session = await ensureSessionRole("merchant");

    if (session === null || getValidSession() === null) {
      this.setData({
        loading: false,
        error: "没有商家权限，请返回工作台重新进入",
      });
      return;
    }

    this.setData({ loading: true, error: "" });

    try {
      const products = await fetchMerchantProducts(session.token);
      const rows: StockRow[] = [];

      for (const product of products) {
        if (productId !== undefined && product.id !== productId) {
          continue;
        }

        for (const sku of product.skus) {
          rows.push({
            id: sku.id,
            productName: product.name,
            skuName: sku.name,
            priceLabel: `¥${formatCents(sku.priceCents)}`,
            stockQuantity: String(sku.stockQuantity),
            unlimitedStock: sku.unlimitedStock,
            soldOut: sku.status === "sold_out" || sku.soldOut,
          });
        }
      }

      this.setData({ rows });
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 401) {
        clearSession();
        wx.navigateTo({ url: "/pages/login/login" });
        return;
      }

      this.setData({
        error: error instanceof Error ? error.message : "加载库存失败",
      });
    } finally {
      this.setData({ loading: false });
    }
  },

  async retryLoad() {
    await this.loadStock(
      this.data.productId.length > 0 ? this.data.productId : undefined,
    );
  },

  onStockInput(event) {
    const index = Number(event.currentTarget.dataset.index);

    if (Number.isInteger(index)) {
      this.updateRow(index, { stockQuantity: event.detail.value });
    }
  },

  onUnlimitedChange(event) {
    const index = Number(event.currentTarget.dataset.index);

    if (Number.isInteger(index)) {
      this.updateRow(index, { unlimitedStock: event.detail.value });
    }
  },

  onSoldOutChange(event) {
    const index = Number(event.currentTarget.dataset.index);

    if (Number.isInteger(index)) {
      this.updateRow(index, { soldOut: event.detail.value });
    }
  },

  updateRow(index, patch) {
    this.setData({
      rows: this.data.rows.map((row, rowIndex) =>
        rowIndex === index ? { ...row, ...patch } : row,
      ),
    });
  },

  async saveRow(event) {
    const index = Number(event.currentTarget.dataset.index);
    const session = getValidSession();
    const row = this.data.rows[index];

    if (
      !Number.isInteger(index) ||
      session === null ||
      row === undefined ||
      this.data.savingId.length > 0
    ) {
      return;
    }

    const stock = Number(row.stockQuantity);

    if (!Number.isInteger(stock) || stock < 0) {
      this.setData({ error: "库存必须是非负整数" });
      return;
    }

    this.setData({ savingId: row.id, error: "" });

    try {
      const updated = await updateMerchantSku(session.token, row.id, {
        stockQuantity: stock,
        unlimitedStock: row.unlimitedStock,
        status: row.soldOut ? "sold_out" : "active",
      });

      this.updateRow(index, {
        stockQuantity: String(updated.stockQuantity),
        unlimitedStock: updated.unlimitedStock,
        soldOut: updated.status === "sold_out" || updated.soldOut,
      });
      wx.showToast({ title: "已保存", icon: "success" });
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 0) {
        await this.loadStock(
          this.data.productId.length > 0 ? this.data.productId : undefined,
        );
        wx.showToast({ title: "网络波动，已刷新状态", icon: "none" });
        this.setData({ error: "" });
      } else {
        this.setData({
          error: error instanceof Error ? error.message : "保存库存失败",
        });
      }
    } finally {
      this.setData({ savingId: "" });
    }
  },
});

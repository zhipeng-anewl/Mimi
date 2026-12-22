import { randomUUID } from "node:crypto";

import { describe, expect, it } from "vitest";

import type {
  CatalogRepository,
  ProductRecord,
  SkuInput,
  SkuRecord,
  SkuUpdateInput,
} from "@/lib/modules/catalog/types";
import {
  createProduct,
  listStorefrontProducts,
  updateSku,
} from "@/lib/modules/catalog/service";
import { DomainError } from "@/lib/shared/errors";

class MemoryCatalogRepository implements CatalogRepository {
  readonly products = new Map<string, ProductRecord>();

  async listProducts(merchantId: string): Promise<ProductRecord[]> {
    return [...this.products.values()].filter(
      (product) => product.merchantId === merchantId,
    );
  }

  async listActiveProducts(merchantId: string): Promise<ProductRecord[]> {
    return [...this.products.values()].filter(
      (product) =>
        product.merchantId === merchantId && product.status === "active",
    );
  }

  async findProduct(
    merchantId: string,
    productId: string,
  ): Promise<ProductRecord | null> {
    const product = this.products.get(productId);
    return product !== undefined && product.merchantId === merchantId
      ? product
      : null;
  }

  async createProduct(
    merchantId: string,
    input: {
      name: string;
      description: string;
      imageFileId: string | null;
      status: ProductRecord["status"];
      skus: readonly SkuInput[];
    },
  ): Promise<ProductRecord> {
    const now = new Date();
    const productId = randomUUID();
    const product: ProductRecord = {
      id: productId,
      merchantId,
      name: input.name,
      description: input.description,
      imageFileId: input.imageFileId,
      status: input.status,
      displayOrder: this.products.size,
      skus: input.skus.map((sku) => ({
        id: randomUUID(),
        productId,
        name: sku.name,
        priceCents: sku.priceCents,
        stockQuantity: sku.stockQuantity,
        reservedQuantity: 0,
        unlimitedStock: sku.unlimitedStock,
        status: sku.status ?? "active",
        version: 1,
        createdAt: now,
        updatedAt: now,
      })),
      createdAt: now,
      updatedAt: now,
    };
    this.products.set(product.id, product);
    return product;
  }

  async updateProduct(
    merchantId: string,
    productId: string,
    input: {
      name?: string;
      description?: string;
      imageFileId?: string | null;
      status?: ProductRecord["status"];
      displayOrder?: number;
    },
  ): Promise<ProductRecord | null> {
    const product = await this.findProduct(merchantId, productId);

    if (product === null) {
      return null;
    }

    const updated = { ...product, ...input };
    this.products.set(productId, updated);
    return updated;
  }

  async reorderProducts(
    merchantId: string,
    productIds: readonly string[],
  ): Promise<void> {
    productIds.forEach((productId, index) => {
      const product = this.products.get(productId);

      if (product !== undefined && product.merchantId === merchantId) {
        this.products.set(productId, { ...product, displayOrder: index });
      }
    });
  }

  async setProductSoldOut(
    merchantId: string,
    productId: string,
    soldOut: boolean,
  ): Promise<ProductRecord | null> {
    const product = await this.findProduct(merchantId, productId);

    if (product === null) {
      return null;
    }

    const updated: ProductRecord = {
      ...product,
      skus: product.skus.map((sku) =>
        sku.status === "hidden"
          ? sku
          : { ...sku, status: soldOut ? "sold_out" : "active" },
      ),
    };
    this.products.set(productId, updated);
    return updated;
  }

  async findSku(merchantId: string, skuId: string): Promise<SkuRecord | null> {
    for (const product of this.products.values()) {
      if (product.merchantId !== merchantId) {
        continue;
      }

      const sku = product.skus.find((item) => item.id === skuId);

      if (sku !== undefined) {
        return sku;
      }
    }

    return null;
  }

  async updateSku(
    skuId: string,
    input: SkuUpdateInput,
  ): Promise<SkuRecord | null> {
    for (const [productId, product] of this.products) {
      const sku = product.skus.find((item) => item.id === skuId);

      if (sku === undefined) {
        continue;
      }

      const updated: SkuRecord = {
        ...sku,
        ...(input.name === undefined ? {} : { name: input.name }),
        ...(input.priceCents === undefined
          ? {}
          : { priceCents: input.priceCents }),
        ...(input.stockQuantity === undefined
          ? {}
          : { stockQuantity: input.stockQuantity }),
        ...(input.unlimitedStock === undefined
          ? {}
          : { unlimitedStock: input.unlimitedStock }),
        ...(input.status === undefined ? {} : { status: input.status }),
        version: sku.version + 1,
      };
      this.products.set(productId, {
        ...product,
        skus: product.skus.map((item) =>
          item.id === skuId ? updated : item,
        ),
      });
      return updated;
    }

    return null;
  }
}

function createFixture() {
  const repository = new MemoryCatalogRepository();
  const deps = { repository };

  return { repository, deps };
}

describe("catalog service", () => {
  it("creates a product with multiple SKUs and computes availability", async () => {
    const { deps } = createFixture();
    const product = await createProduct(
      "merchant-1",
      {
        name: "黄焖鸡米饭",
        status: "active",
        skus: [
          {
            name: "小份",
            priceCents: 1500,
            stockQuantity: 20,
            unlimitedStock: false,
          },
          {
            name: "大份",
            priceCents: 1800,
            stockQuantity: 15,
            unlimitedStock: false,
          },
        ],
      },
      deps,
    );

    expect(product.name).toBe("黄焖鸡米饭");
    expect(product.skus).toHaveLength(2);
    expect(product.skus[0]?.availableQuantity).toBe(20);
    expect(product.skus[0]?.soldOut).toBe(false);
  });

  it("rejects duplicate SKU names and empty SKU lists", async () => {
    const { deps } = createFixture();

    await expect(
      createProduct(
        "merchant-1",
        {
          name: "重复规格",
          status: "active",
          skus: [
            {
              name: "大份",
              priceCents: 1000,
              stockQuantity: 1,
              unlimitedStock: false,
            },
            {
              name: "大份",
              priceCents: 1200,
              stockQuantity: 1,
              unlimitedStock: false,
            },
          ],
        },
        deps,
      ),
    ).rejects.toMatchObject({ code: "DUPLICATE_SKU_NAME" });

    await expect(
      createProduct(
        "merchant-1",
        { name: "无规格商品", status: "active", skus: [] },
        deps,
      ),
    ).rejects.toMatchObject({ code: "SKU_REQUIRED" });
  });

  it("marks a SKU sold out when stock reaches zero", async () => {
    const { deps } = createFixture();
    const product = await createProduct(
      "merchant-1",
      {
        name: "矿泉水",
        status: "active",
        skus: [
          {
            name: "默认",
            priceCents: 200,
            stockQuantity: 10,
            unlimitedStock: false,
          },
        ],
      },
      deps,
    );
    const skuId = product.skus[0]?.id;

    if (skuId === undefined) {
      throw new Error("missing sku");
    }

    const updated = await updateSku(
      "merchant-1",
      skuId,
      { stockQuantity: 0 },
      deps,
    );

    expect(updated.availableQuantity).toBe(0);
    expect(updated.soldOut).toBe(true);
  });

  it("does not allow stock below reserved quantity and supports unlimited stock", async () => {
    const { repository, deps } = createFixture();
    const product = await createProduct(
      "merchant-1",
      {
        name: "测试商品",
        status: "active",
        skus: [
          {
            name: "默认",
            priceCents: 500,
            stockQuantity: 10,
            unlimitedStock: false,
          },
        ],
      },
      deps,
    );
    const skuId = product.skus[0]?.id;

    if (skuId === undefined) {
      throw new Error("missing sku");
    }

    const stored = repository.products.get(product.id);

    if (stored === undefined) {
      throw new Error("missing product");
    }

    repository.products.set(product.id, {
      ...stored,
      skus: stored.skus.map((sku) =>
        sku.id === skuId ? { ...sku, reservedQuantity: 5 } : sku,
      ),
    });

    await expect(
      updateSku("merchant-1", skuId, { stockQuantity: 3 }, deps),
    ).rejects.toBeInstanceOf(DomainError);

    const unlimited = await updateSku(
      "merchant-1",
      skuId,
      { unlimitedStock: true },
      deps,
    );
    expect(unlimited.availableQuantity).toBeNull();
  });

  it("only exposes active products in the storefront", async () => {
    const { deps } = createFixture();
    await createProduct(
      "merchant-1",
      {
        name: "草稿商品",
        status: "draft",
        skus: [
          {
            name: "默认",
            priceCents: 100,
            stockQuantity: 1,
            unlimitedStock: false,
          },
        ],
      },
      deps,
    );
    await createProduct(
      "merchant-1",
      {
        name: "上架商品",
        status: "active",
        skus: [
          {
            name: "默认",
            priceCents: 100,
            stockQuantity: 1,
            unlimitedStock: false,
          },
        ],
      },
      deps,
    );

    const storefront = await listStorefrontProducts("merchant-1", deps);
    expect(storefront.map((product) => product.name)).toEqual(["上架商品"]);
  });
});

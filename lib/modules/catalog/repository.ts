import { and, asc, eq, inArray, max, sql, type SQL } from "drizzle-orm";

import { getDb } from "@/lib/db/client";
import {
  productSkus,
  products,
  type ProductSkuStatus,
  type ProductStatus,
} from "@/lib/db/schema";
import type { SkuInput, SkuUpdateInput } from "./types";

import type {
  CatalogRepository,
  ProductRecord,
  SkuRecord,
} from "./types";

type ProductRow = typeof products.$inferSelect;
type SkuRow = typeof productSkus.$inferSelect;

function mapSku(row: SkuRow): SkuRecord {
  return {
    id: row.id,
    productId: row.productId,
    name: row.name,
    priceCents: row.priceCents,
    stockQuantity: row.stockQuantity,
    reservedQuantity: row.reservedQuantity,
    unlimitedStock: row.unlimitedStock,
    status: row.status as ProductSkuStatus,
    version: row.version,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function mapProduct(row: ProductRow, skus: SkuRecord[]): ProductRecord {
  return {
    id: row.id,
    merchantId: row.merchantId,
    name: row.name,
    description: row.description,
    imageFileId: row.imageFileId,
    status: row.status as ProductStatus,
    displayOrder: row.displayOrder,
    skus,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function groupProducts(
  rows: readonly {
    product: ProductRow;
    sku: SkuRow | null;
  }[],
): ProductRecord[] {
  const byId = new Map<string, { product: ProductRow; skus: SkuRecord[] }>();

  for (const row of rows) {
    const existing = byId.get(row.product.id);

    if (existing === undefined) {
      byId.set(row.product.id, {
        product: row.product,
        skus: row.sku === null ? [] : [mapSku(row.sku)],
      });
      continue;
    }

    if (row.sku !== null) {
      existing.skus.push(mapSku(row.sku));
    }
  }

  return [...byId.values()].map((entry) =>
    mapProduct(entry.product, entry.skus),
  );
}

export function createDrizzleCatalogRepository(): CatalogRepository {
  const repository: CatalogRepository = {
    async listProducts(merchantId) {
      const rows = await getDb()
        .select({ product: products, sku: productSkus })
        .from(products)
        .leftJoin(productSkus, eq(productSkus.productId, products.id))
        .where(eq(products.merchantId, merchantId))
        .orderBy(
          asc(products.displayOrder),
          asc(products.createdAt),
          asc(productSkus.createdAt),
        );

      return groupProducts(rows);
    },

    async listActiveProducts(merchantId) {
      const rows = await getDb()
        .select({ product: products, sku: productSkus })
        .from(products)
        .leftJoin(
          productSkus,
          and(
            eq(productSkus.productId, products.id),
            inArray(productSkus.status, ["active", "sold_out"]),
          ),
        )
        .where(
          and(
            eq(products.merchantId, merchantId),
            eq(products.status, "active"),
          ),
        )
        .orderBy(
          asc(products.displayOrder),
          asc(products.createdAt),
          asc(productSkus.createdAt),
        );

      return groupProducts(rows);
    },

    async findProduct(merchantId, productId) {
      const rows = await getDb()
        .select({ product: products, sku: productSkus })
        .from(products)
        .leftJoin(productSkus, eq(productSkus.productId, products.id))
        .where(
          and(
            eq(products.merchantId, merchantId),
            eq(products.id, productId),
          ),
        )
        .orderBy(asc(productSkus.createdAt));

      const result = groupProducts(rows);
      return result[0] ?? null;
    },

    async createProduct(merchantId, input) {
      const db = getDb();
      let productId: string | undefined;

      await db.transaction(async (tx) => {
        const orderRow = await tx
          .select({ value: max(products.displayOrder) })
          .from(products)
          .where(eq(products.merchantId, merchantId));
        const displayOrder = Number(orderRow[0]?.value ?? -1) + 1;

        const inserted = await tx
          .insert(products)
          .values({
            merchantId,
            name: input.name,
            description: input.description,
            imageFileId: input.imageFileId,
            status: input.status,
            displayOrder,
          })
          .returning({ id: products.id });

        productId = inserted[0]?.id;

        const newProductId = productId;

        if (newProductId === undefined) {
          throw new Error("商品创建失败");
        }

        await tx.insert(productSkus).values(
          input.skus.map((sku) => ({
            productId: newProductId,
            name: sku.name,
            priceCents: sku.priceCents,
            stockQuantity: sku.stockQuantity,
            unlimitedStock: sku.unlimitedStock,
            status: sku.status ?? "active",
          })),
        );
      });

      if (productId === undefined) {
        throw new Error("商品创建失败");
      }

      const product = await repository.findProduct(merchantId, productId);

      if (product === null) {
        throw new Error("商品创建后读取失败");
      }

      return product;
    },

    async updateProduct(merchantId, productId, input) {
      const setValues: {
        name?: string;
        description?: string;
        imageFileId?: string | null;
        status?: ProductStatus;
        displayOrder?: number;
        updatedAt: Date;
      } = { updatedAt: new Date() };

      if (input.name !== undefined) setValues.name = input.name;
      if (input.description !== undefined) setValues.description = input.description;
      if (input.imageFileId !== undefined) setValues.imageFileId = input.imageFileId;
      if (input.status !== undefined) setValues.status = input.status;
      if (input.displayOrder !== undefined) setValues.displayOrder = input.displayOrder;

      const rows = await getDb()
        .update(products)
        .set(setValues)
        .where(
          and(
            eq(products.merchantId, merchantId),
            eq(products.id, productId),
          ),
        )
        .returning({ id: products.id });

      if (rows.length === 0) {
        return null;
      }

      return repository.findProduct(merchantId, productId);
    },

    async reorderProducts(merchantId, productIds) {
      const db = getDb();

      await db.transaction(async (tx) => {
        for (const [index, productId] of productIds.entries()) {
          await tx
            .update(products)
            .set({ displayOrder: index, updatedAt: new Date() })
            .where(
              and(
                eq(products.merchantId, merchantId),
                eq(products.id, productId),
              ),
            );
        }
      });
    },

    async setProductSoldOut(merchantId, productId, soldOut) {
      const db = getDb();
      let found = false;

      await db.transaction(async (tx) => {
        const rows = await tx
          .select({ id: products.id })
          .from(products)
          .where(
            and(
              eq(products.merchantId, merchantId),
              eq(products.id, productId),
            ),
          )
          .limit(1);

        if (rows.length === 0) {
          return;
        }

        found = true;

        await tx
          .update(productSkus)
          .set({
            status: soldOut ? "sold_out" : "active",
            version: sql`${productSkus.version} + 1`,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(productSkus.productId, productId),
              inArray(productSkus.status, ["active", "sold_out"]),
            ),
          );
      });

      return found ? repository.findProduct(merchantId, productId) : null;
    },

    async findSku(merchantId, skuId) {
      const rows = await getDb()
        .select({ sku: productSkus })
        .from(productSkus)
        .innerJoin(products, eq(productSkus.productId, products.id))
        .where(
          and(
            eq(products.merchantId, merchantId),
            eq(productSkus.id, skuId),
          ),
        )
        .limit(1);

      const row = rows[0];
      return row === undefined ? null : mapSku(row.sku);
    },

    async updateSku(skuId, input) {
      const setValues: {
        name?: string;
        priceCents?: number;
        stockQuantity?: number;
        unlimitedStock?: boolean;
        status?: ProductSkuStatus;
        updatedAt: Date;
        version: SQL;
      } = {
        updatedAt: new Date(),
        version: sql`${productSkus.version} + 1`,
      };

      if (input.name !== undefined) setValues.name = input.name;
      if (input.priceCents !== undefined) setValues.priceCents = input.priceCents;
      if (input.stockQuantity !== undefined) setValues.stockQuantity = input.stockQuantity;
      if (input.unlimitedStock !== undefined) setValues.unlimitedStock = input.unlimitedStock;
      if (input.status !== undefined) setValues.status = input.status;

      const rows = await getDb()
        .update(productSkus)
        .set(setValues)
        .where(eq(productSkus.id, skuId))
        .returning();

      const row = rows[0];
      return row === undefined ? null : mapSku(row);
    },
  };

  return repository;
}

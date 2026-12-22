import type {
  ProductSkuStatus,
  ProductStatus,
} from "@/lib/db/schema/enums";
import { DomainError } from "@/lib/shared/errors";

import type {
  CatalogRepository,
  ProductCreateInput,
  ProductRecord,
  ProductUpdateInput,
  ProductView,
  SkuInput,
  SkuRecord,
  SkuUpdateInput,
  SkuView,
} from "./types";

export interface CatalogServiceDependencies {
  readonly repository: CatalogRepository;
}

function normalizeText(value: string, field: string, maxLength: number): string {
  const text = value.trim();

  if (text.length === 0 || text.length > maxLength) {
    throw new DomainError(
      "INVALID_TEXT",
      `${field}不能为空且不能超过 ${maxLength} 字`,
      400,
    );
  }

  return text;
}

function assertPrice(value: number): number {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new DomainError("INVALID_PRICE", "价格必须是非负整数分", 400);
  }

  return value;
}

function assertStock(value: number): number {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new DomainError("INVALID_STOCK", "库存必须是非负整数", 400);
  }

  return value;
}

function validateSkus(skus: readonly SkuInput[]): SkuInput[] {
  if (skus.length === 0) {
    throw new DomainError("SKU_REQUIRED", "商品至少需要一个规格", 400);
  }

  const names = new Set<string>();

  return skus.map((sku) => {
    const name = normalizeText(sku.name, "规格名称", 80);

    if (names.has(name)) {
      throw new DomainError("DUPLICATE_SKU_NAME", "规格名称不能重复", 400);
    }

    names.add(name);

    return {
      ...sku,
      name,
      priceCents: assertPrice(sku.priceCents),
      stockQuantity: assertStock(sku.stockQuantity),
    };
  });
}

function toSkuView(sku: SkuRecord): SkuView {
  const availableQuantity = sku.unlimitedStock
    ? null
    : Math.max(0, sku.stockQuantity - sku.reservedQuantity);

  return {
    id: sku.id,
    name: sku.name,
    priceCents: sku.priceCents,
    stockQuantity: sku.stockQuantity,
    reservedQuantity: sku.reservedQuantity,
    availableQuantity,
    unlimitedStock: sku.unlimitedStock,
    status: sku.status,
    soldOut:
      sku.status === "sold_out" ||
      (!sku.unlimitedStock && availableQuantity === 0),
  };
}

export function toProductView(product: ProductRecord): ProductView {
  return {
    id: product.id,
    name: product.name,
    description: product.description,
    imageFileId: product.imageFileId,
    status: product.status,
    displayOrder: product.displayOrder,
    skus: product.skus.map(toSkuView),
  };
}

export async function listMerchantProducts(
  merchantId: string,
  deps: CatalogServiceDependencies,
): Promise<ProductView[]> {
  const products = await deps.repository.listProducts(merchantId);
  return products.map(toProductView);
}

export async function listStorefrontProducts(
  merchantId: string,
  deps: CatalogServiceDependencies,
): Promise<ProductView[]> {
  const products = await deps.repository.listActiveProducts(merchantId);
  return products.map(toProductView);
}

export async function createProduct(
  merchantId: string,
  input: ProductCreateInput,
  deps: CatalogServiceDependencies,
): Promise<ProductView> {
  const product = await deps.repository.createProduct(merchantId, {
    name: normalizeText(input.name, "商品名称", 120),
    description: (input.description ?? "").trim(),
    imageFileId: input.imageFileId ?? null,
    status: input.status ?? "draft",
    skus: validateSkus(input.skus),
  });

  return toProductView(product);
}

export async function updateProduct(
  merchantId: string,
  productId: string,
  input: ProductUpdateInput,
  deps: CatalogServiceDependencies,
): Promise<ProductView> {
  const existing = await deps.repository.findProduct(merchantId, productId);

  if (existing === null) {
    throw new DomainError("PRODUCT_NOT_FOUND", "商品不存在", 404);
  }

  const update: Parameters<CatalogRepository["updateProduct"]>[2] = {};

  if (input.name !== undefined) {
    update.name = normalizeText(input.name, "商品名称", 120);
  }
  if (input.description !== undefined) {
    update.description = input.description.trim();
  }
  if (input.imageFileId !== undefined) {
    update.imageFileId = input.imageFileId;
  }
  if (input.status !== undefined) {
    update.status = input.status;
  }
  if (input.displayOrder !== undefined) {
    if (!Number.isSafeInteger(input.displayOrder) || input.displayOrder < 0) {
      throw new DomainError("INVALID_ORDER", "排序值必须是非负整数", 400);
    }
    update.displayOrder = input.displayOrder;
  }

  const product = await deps.repository.updateProduct(
    merchantId,
    productId,
    update,
  );

  if (product === null) {
    throw new DomainError("PRODUCT_NOT_FOUND", "商品不存在", 404);
  }

  return toProductView(product);
}

export async function setProductSoldOut(
  merchantId: string,
  productId: string,
  soldOut: boolean,
  deps: CatalogServiceDependencies,
): Promise<ProductView> {
  const product = await deps.repository.setProductSoldOut(
    merchantId,
    productId,
    soldOut,
  );

  if (product === null) {
    throw new DomainError("PRODUCT_NOT_FOUND", "商品不存在", 404);
  }

  return toProductView(product);
}

export async function reorderProducts(
  merchantId: string,
  productIds: readonly string[],
  deps: CatalogServiceDependencies,
): Promise<void> {
  const uniqueIds = new Set(productIds);

  if (uniqueIds.size !== productIds.length) {
    throw new DomainError("DUPLICATE_PRODUCT_IDS", "商品排序不能重复", 400);
  }

  await deps.repository.reorderProducts(merchantId, productIds);
}

export async function updateSku(
  merchantId: string,
  skuId: string,
  input: SkuUpdateInput,
  deps: CatalogServiceDependencies,
): Promise<SkuView> {
  const existing = await deps.repository.findSku(merchantId, skuId);

  if (existing === null) {
    throw new DomainError("SKU_NOT_FOUND", "商品规格不存在", 404);
  }

  const update: {
    name?: string;
    priceCents?: number;
    stockQuantity?: number;
    unlimitedStock?: boolean;
    status?: ProductSkuStatus;
  } = {};

  if (input.name !== undefined) {
    update.name = normalizeText(input.name, "规格名称", 80);
  }
  if (input.priceCents !== undefined) {
    update.priceCents = assertPrice(input.priceCents);
  }
  if (input.stockQuantity !== undefined) {
    const stockQuantity = assertStock(input.stockQuantity);

    if (stockQuantity < existing.reservedQuantity) {
      throw new DomainError(
        "STOCK_BELOW_RESERVED",
        "库存不能低于已预留数量",
        409,
      );
    }

    update.stockQuantity = stockQuantity;
  }
  if (input.unlimitedStock !== undefined) {
    update.unlimitedStock = input.unlimitedStock;
  }
  if (input.status !== undefined) {
    update.status = input.status;
  }

  const sku = await deps.repository.updateSku(skuId, update);

  if (sku === null) {
    throw new DomainError("SKU_NOT_FOUND", "商品规格不存在", 404);
  }

  return toSkuView(sku);
}

export async function updateSkuStock(
  merchantId: string,
  skuId: string,
  input: {
    stockQuantity?: number;
    unlimitedStock?: boolean;
    status?: ProductSkuStatus;
  },
  deps: CatalogServiceDependencies,
): Promise<SkuView> {
  return updateSku(merchantId, skuId, input, deps);
}

export async function getMerchantProduct(
  merchantId: string,
  productId: string,
  deps: CatalogServiceDependencies,
): Promise<ProductView> {
  const product = await deps.repository.findProduct(merchantId, productId);

  if (product === null) {
    throw new DomainError("PRODUCT_NOT_FOUND", "商品不存在", 404);
  }

  return toProductView(product);
}

export function isProductStatus(value: string): value is ProductStatus {
  return value === "draft" || value === "active" || value === "hidden";
}

export function isSkuStatus(value: string): value is ProductSkuStatus {
  return value === "active" || value === "sold_out" || value === "hidden";
}

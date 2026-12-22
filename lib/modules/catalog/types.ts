import type {
  ProductSkuStatus,
  ProductStatus,
} from "@/lib/db/schema/enums";

export interface SkuRecord {
  readonly id: string;
  readonly productId: string;
  readonly name: string;
  readonly priceCents: number;
  readonly stockQuantity: number;
  readonly reservedQuantity: number;
  readonly unlimitedStock: boolean;
  readonly status: ProductSkuStatus;
  readonly version: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface ProductRecord {
  readonly id: string;
  readonly merchantId: string;
  readonly name: string;
  readonly description: string;
  readonly imageFileId: string | null;
  readonly status: ProductStatus;
  readonly displayOrder: number;
  readonly skus: readonly SkuRecord[];
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface SkuView {
  readonly id: string;
  readonly name: string;
  readonly priceCents: number;
  readonly stockQuantity: number;
  readonly reservedQuantity: number;
  readonly availableQuantity: number | null;
  readonly unlimitedStock: boolean;
  readonly status: ProductSkuStatus;
  readonly soldOut: boolean;
}

export interface ProductView {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly imageFileId: string | null;
  readonly status: ProductStatus;
  readonly displayOrder: number;
  readonly skus: readonly SkuView[];
}

export interface SkuInput {
  readonly name: string;
  readonly priceCents: number;
  readonly stockQuantity: number;
  readonly unlimitedStock: boolean;
  readonly status?: ProductSkuStatus;
}

export interface ProductCreateInput {
  readonly name: string;
  readonly description?: string;
  readonly imageFileId?: string | null;
  readonly status?: ProductStatus;
  readonly skus: readonly SkuInput[];
}

export interface ProductUpdateInput {
  readonly name?: string;
  readonly description?: string;
  readonly imageFileId?: string | null;
  readonly status?: ProductStatus;
  readonly displayOrder?: number;
}

export interface SkuUpdateInput {
  readonly name?: string;
  readonly priceCents?: number;
  readonly status?: ProductSkuStatus;
  readonly stockQuantity?: number;
  readonly unlimitedStock?: boolean;
}

export interface CatalogRepository {
  listProducts(merchantId: string): Promise<ProductRecord[]>;
  listActiveProducts(merchantId: string): Promise<ProductRecord[]>;
  findProduct(
    merchantId: string,
    productId: string,
  ): Promise<ProductRecord | null>;
  createProduct(
    merchantId: string,
    input: {
      name: string;
      description: string;
      imageFileId: string | null;
      status: ProductStatus;
      skus: readonly SkuInput[];
    },
  ): Promise<ProductRecord>;
  updateProduct(
    merchantId: string,
    productId: string,
    input: {
      name?: string;
      description?: string;
      imageFileId?: string | null;
      status?: ProductStatus;
      displayOrder?: number;
    },
  ): Promise<ProductRecord | null>;
  reorderProducts(merchantId: string, productIds: readonly string[]): Promise<void>;
  setProductSoldOut(
    merchantId: string,
    productId: string,
    soldOut: boolean,
  ): Promise<ProductRecord | null>;
  findSku(
    merchantId: string,
    skuId: string,
  ): Promise<SkuRecord | null>;
  updateSku(skuId: string, input: SkuUpdateInput): Promise<SkuRecord | null>;
}

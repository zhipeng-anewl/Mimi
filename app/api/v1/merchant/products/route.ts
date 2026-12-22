import { z } from "zod";

import {
  PRODUCT_SKU_STATUSES,
  PRODUCT_STATUSES,
} from "@/lib/db/schema/enums";
import { jsonOk, withApiErrorHandling } from "@/lib/http/response";
import { parseJsonBody } from "@/lib/http/validation";
import { createCatalogServiceDependencies } from "@/lib/modules/catalog/dependencies";
import {
  createProduct,
  listMerchantProducts,
} from "@/lib/modules/catalog/service";
import { createMerchantServiceDependencies } from "@/lib/modules/merchants/dependencies";
import { requireMerchantSession } from "@/lib/modules/merchants/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const skuSchema = z.object({
  name: z.string().trim().min(1).max(80),
  priceCents: z.number().int().min(0),
  stockQuantity: z.number().int().min(0),
  unlimitedStock: z.boolean().default(false),
  status: z.enum(PRODUCT_SKU_STATUSES).optional(),
});

const productCreateSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(2_000).optional(),
  imageFileId: z.string().uuid().nullable().optional(),
  status: z.enum(PRODUCT_STATUSES).default("draft"),
  skus: z.array(skuSchema).min(1),
});

export const GET = withApiErrorHandling(async (request, requestId) => {
  const deps = createMerchantServiceDependencies();
  const { merchantContext } = await requireMerchantSession(request, deps);
  const products = await listMerchantProducts(
    merchantContext.merchant.id,
    createCatalogServiceDependencies(),
  );

  return jsonOk({ products }, requestId);
});

export const POST = withApiErrorHandling(async (request, requestId) => {
  const body = await parseJsonBody(request, productCreateSchema);
  const deps = createMerchantServiceDependencies();
  const { merchantContext } = await requireMerchantSession(request, deps);
  const product = await createProduct(
    merchantContext.merchant.id,
    body,
    createCatalogServiceDependencies(),
  );

  return jsonOk({ product }, requestId);
});

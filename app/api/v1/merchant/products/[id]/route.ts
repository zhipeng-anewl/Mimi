import { z } from "zod";

import { PRODUCT_STATUSES } from "@/lib/db/schema/enums";
import {
  jsonOk,
  withApiErrorHandlingContext,
} from "@/lib/http/response";
import { parseJsonBody } from "@/lib/http/validation";
import { createCatalogServiceDependencies } from "@/lib/modules/catalog/dependencies";
import {
  getMerchantProduct,
  updateProduct,
} from "@/lib/modules/catalog/service";
import { createMerchantServiceDependencies } from "@/lib/modules/merchants/dependencies";
import { requireMerchantSession } from "@/lib/modules/merchants/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  readonly params: Promise<{ id: string }>;
}

const productUpdateSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    description: z.string().trim().max(2_000),
    imageFileId: z.string().uuid().nullable(),
    status: z.enum(PRODUCT_STATUSES),
    displayOrder: z.number().int().min(0),
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, {
    message: "至少需要提交一个字段",
  });

export const GET = withApiErrorHandlingContext<RouteContext>(
  async (request, requestId, context) => {
    const { id } = await context.params;
    const productId = z.string().uuid().parse(id);
    const deps = createMerchantServiceDependencies();
    const { merchantContext } = await requireMerchantSession(request, deps);
    const product = await getMerchantProduct(
      merchantContext.merchant.id,
      productId,
      createCatalogServiceDependencies(),
    );

    return jsonOk({ product }, requestId);
  },
);

export const PATCH = withApiErrorHandlingContext<RouteContext>(
  async (request, requestId, context) => {
    const { id } = await context.params;
    const productId = z.string().uuid().parse(id);
    const body = await parseJsonBody(request, productUpdateSchema);
    const deps = createMerchantServiceDependencies();
    const { merchantContext } = await requireMerchantSession(request, deps);
    const product = await updateProduct(
      merchantContext.merchant.id,
      productId,
      body,
      createCatalogServiceDependencies(),
    );

    return jsonOk({ product }, requestId);
  },
);

// 微信小程序 wx.request 不支持 PATCH。
export const PUT = PATCH;

import { z } from "zod";

import { PRODUCT_SKU_STATUSES } from "@/lib/db/schema/enums";
import {
  jsonOk,
  withApiErrorHandlingContext,
} from "@/lib/http/response";
import { parseJsonBody } from "@/lib/http/validation";
import { createCatalogServiceDependencies } from "@/lib/modules/catalog/dependencies";
import { updateSku } from "@/lib/modules/catalog/service";
import { createMerchantServiceDependencies } from "@/lib/modules/merchants/dependencies";
import { requireMerchantSession } from "@/lib/modules/merchants/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  readonly params: Promise<{ id: string }>;
}

const skuUpdateSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    priceCents: z.number().int().min(0),
    stockQuantity: z.number().int().min(0),
    unlimitedStock: z.boolean(),
    status: z.enum(PRODUCT_SKU_STATUSES),
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, {
    message: "至少需要提交一个字段",
  });

export const PATCH = withApiErrorHandlingContext<RouteContext>(
  async (request, requestId, context) => {
    const { id } = await context.params;
    const skuId = z.string().uuid().parse(id);
    const body = await parseJsonBody(request, skuUpdateSchema);
    const deps = createMerchantServiceDependencies();
    const { merchantContext } = await requireMerchantSession(request, deps);
    const sku = await updateSku(
      merchantContext.merchant.id,
      skuId,
      body,
      createCatalogServiceDependencies(),
    );

    return jsonOk({ sku }, requestId);
  },
);

// 微信小程序 wx.request 不支持 PATCH。
export const PUT = PATCH;

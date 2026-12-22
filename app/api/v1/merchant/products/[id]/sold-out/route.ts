import { z } from "zod";

import {
  jsonOk,
  withApiErrorHandlingContext,
} from "@/lib/http/response";
import { parseJsonBody } from "@/lib/http/validation";
import { createCatalogServiceDependencies } from "@/lib/modules/catalog/dependencies";
import { setProductSoldOut } from "@/lib/modules/catalog/service";
import { createMerchantServiceDependencies } from "@/lib/modules/merchants/dependencies";
import { requireMerchantSession } from "@/lib/modules/merchants/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  readonly params: Promise<{ id: string }>;
}

const soldOutSchema = z.object({
  soldOut: z.boolean(),
});

export const POST = withApiErrorHandlingContext<RouteContext>(
  async (request, requestId, context) => {
    const { id } = await context.params;
    const productId = z.string().uuid().parse(id);
    const body = await parseJsonBody(request, soldOutSchema);
    const { merchantContext } = await requireMerchantSession(
      request,
      createMerchantServiceDependencies(),
    );
    const product = await setProductSoldOut(
      merchantContext.merchant.id,
      productId,
      body.soldOut,
      createCatalogServiceDependencies(),
    );

    return jsonOk({ product }, requestId);
  },
);

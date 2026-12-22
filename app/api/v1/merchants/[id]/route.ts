import { z } from "zod";

import {
  jsonOk,
  withApiErrorHandlingContext,
} from "@/lib/http/response";
import { createCatalogServiceDependencies } from "@/lib/modules/catalog/dependencies";
import { listStorefrontProducts } from "@/lib/modules/catalog/service";
import { createMerchantServiceDependencies } from "@/lib/modules/merchants/dependencies";
import { getMerchantView } from "@/lib/modules/merchants/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  readonly params: Promise<{ id: string }>;
}

export const GET = withApiErrorHandlingContext<RouteContext>(
  async (_request, requestId, context) => {
    const { id } = await context.params;
    const merchantId = z.string().uuid().parse(id);
    const deps = createMerchantServiceDependencies();
    const merchant = await getMerchantView(merchantId, deps);
    const products = await listStorefrontProducts(
      merchantId,
      createCatalogServiceDependencies(),
    );

    return jsonOk({ merchant, products }, requestId);
  },
);

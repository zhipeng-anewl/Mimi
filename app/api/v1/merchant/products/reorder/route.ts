import { z } from "zod";

import { jsonOk, withApiErrorHandling } from "@/lib/http/response";
import { parseJsonBody } from "@/lib/http/validation";
import { createCatalogServiceDependencies } from "@/lib/modules/catalog/dependencies";
import { reorderProducts } from "@/lib/modules/catalog/service";
import { createMerchantServiceDependencies } from "@/lib/modules/merchants/dependencies";
import { requireMerchantSession } from "@/lib/modules/merchants/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const reorderSchema = z.object({
  productIds: z.array(z.string().uuid()).min(1),
});

export const POST = withApiErrorHandling(async (request, requestId) => {
  const body = await parseJsonBody(request, reorderSchema);
  const deps = createMerchantServiceDependencies();
  const { merchantContext } = await requireMerchantSession(request, deps);

  await reorderProducts(
    merchantContext.merchant.id,
    body.productIds,
    createCatalogServiceDependencies(),
  );

  return jsonOk({ reordered: true }, requestId);
});

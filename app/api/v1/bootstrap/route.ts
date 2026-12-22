import { jsonOk, withApiErrorHandling } from "@/lib/http/response";
import { createDrizzleBootstrapRepository } from "@/lib/modules/bootstrap/repository";
import { getBootstrap } from "@/lib/modules/bootstrap/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = withApiErrorHandling(async (_request, requestId) => {
  const bootstrap = await getBootstrap(createDrizzleBootstrapRepository());

  return jsonOk(bootstrap, requestId);
});

import { jsonOk, withApiErrorHandling } from "@/lib/http/response";
import { createAddressServiceDependencies } from "@/lib/modules/addresses/dependencies";
import { listDormBuildings } from "@/lib/modules/addresses/service";
import {
  CAMPUS_NAME,
  DORM_ZONE_NAME,
} from "@/lib/modules/areas/catalog";
import { toDormBuildingOptions } from "@/lib/modules/areas/options";
import { createUserAuthDependencies } from "@/lib/modules/auth/user-dependencies";
import { requireUserSession } from "@/lib/modules/auth/user-session";
import { assertUserActiveRole } from "@/lib/modules/auth/user-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = withApiErrorHandling(async (request, requestId) => {
  const session = await requireUserSession(
    request,
    createUserAuthDependencies(),
  );
  assertUserActiveRole(session, "customer");

  const buildings = await listDormBuildings(
    createAddressServiceDependencies(),
  );

  return jsonOk(
    {
      campus: { name: CAMPUS_NAME },
      zone: { name: DORM_ZONE_NAME },
      buildings: toDormBuildingOptions(buildings),
    },
    requestId,
  );
});

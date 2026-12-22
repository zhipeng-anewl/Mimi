import { z } from "zod";

import { USER_ROLES } from "@/lib/db/schema/enums";
import { jsonOk, withApiErrorHandling } from "@/lib/http/response";
import { parseJsonBody } from "@/lib/http/validation";
import { createUserAuthDependencies } from "@/lib/modules/auth/user-dependencies";
import { toPublicUserSession } from "@/lib/modules/auth/user-public";
import { requireUserSession } from "@/lib/modules/auth/user-session";
import { switchUserActiveRole } from "@/lib/modules/auth/user-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const roleSchema = z.object({
  role: z.enum(USER_ROLES),
});

export const POST = withApiErrorHandling(async (request, requestId) => {
  const body = await parseJsonBody(request, roleSchema);
  const deps = createUserAuthDependencies();
  const session = await requireUserSession(request, deps);
  const updated = await switchUserActiveRole(session, body.role, deps);

  return jsonOk(toPublicUserSession(updated), requestId);
});

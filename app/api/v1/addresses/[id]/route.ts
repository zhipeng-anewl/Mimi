import { z } from "zod";

import {
  jsonOk,
  withApiErrorHandlingContext,
} from "@/lib/http/response";
import { parseJsonBody } from "@/lib/http/validation";
import { createAddressServiceDependencies } from "@/lib/modules/addresses/dependencies";
import {
  disableAddress,
  getAddress,
  updateAddress,
} from "@/lib/modules/addresses/service";
import { createUserAuthDependencies } from "@/lib/modules/auth/user-dependencies";
import { requireUserSession } from "@/lib/modules/auth/user-session";
import { assertUserActiveRole } from "@/lib/modules/auth/user-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const addressUpdateSchema = z
  .object({
    buildingId: z.string().uuid(),
    floor: z.number().int().min(1).max(7),
    room: z.string().trim().length(3),
    contactName: z.string().trim().min(1).max(80),
    phone: z.string().trim().regex(/^1[3-9]\d{9}$/),
    isDefault: z.boolean(),
  })
  .partial();

interface RouteContext {
  readonly params: Promise<{ id: string }>;
}

export const GET = withApiErrorHandlingContext<RouteContext>(
  async (request, requestId, context) => {
    const { id } = await context.params;
    const addressId = z.string().uuid().parse(id);
    const session = await requireUserSession(
      request,
      createUserAuthDependencies(),
    );
    assertUserActiveRole(session, "customer");

    const address = await getAddress(
      session.userId,
      addressId,
      createAddressServiceDependencies(),
    );

    return jsonOk({ address }, requestId);
  },
);

export const PATCH = withApiErrorHandlingContext<RouteContext>(
  async (request, requestId, context) => {
    const { id } = await context.params;
    const addressId = z.string().uuid().parse(id);
    const body = await parseJsonBody(request, addressUpdateSchema);
    const session = await requireUserSession(
      request,
      createUserAuthDependencies(),
    );
    assertUserActiveRole(session, "customer");

    const address = await updateAddress(
      session.userId,
      addressId,
      body,
      createAddressServiceDependencies(),
    );

    return jsonOk({ address }, requestId);
  },
);

// 微信小程序 wx.request 的 method 类型不支持 PATCH，提供 PUT 作为同一更新语义的别名。
export const PUT = PATCH;

export const DELETE = withApiErrorHandlingContext<RouteContext>(
  async (request, requestId, context) => {
    const { id } = await context.params;
    const addressId = z.string().uuid().parse(id);
    const session = await requireUserSession(
      request,
      createUserAuthDependencies(),
    );
    assertUserActiveRole(session, "customer");

    await disableAddress(
      session.userId,
      addressId,
      createAddressServiceDependencies(),
    );

    return jsonOk({ disabled: true }, requestId);
  },
);

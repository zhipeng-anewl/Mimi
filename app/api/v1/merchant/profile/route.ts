import { z } from "zod";

import { jsonOk, withApiErrorHandling } from "@/lib/http/response";
import { parseJsonBody } from "@/lib/http/validation";
import { createMerchantServiceDependencies } from "@/lib/modules/merchants/dependencies";
import { updateMerchantProfile } from "@/lib/modules/merchants/service";
import { requireMerchantSession } from "@/lib/modules/merchants/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const profileSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    description: z.string().trim().max(2_000),
    logoFileId: z.string().uuid().nullable(),
    pickupPointId: z.string().uuid().nullable(),
    acceptingOrders: z.boolean(),
    prepMinutes: z.number().int().min(0).max(180),
    minOrderCents: z.number().int().min(0),
    packFeeCents: z.number().int().min(0),
    supportsSelfDelivery: z.boolean(),
    supportsPlatformDelivery: z.boolean(),
    contactPhone: z.string().trim().regex(/^1[3-9]\d{9}$/),
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, {
    message: "至少需要提交一个字段",
  });

export const PATCH = withApiErrorHandling(async (request, requestId) => {
  const body = await parseJsonBody(request, profileSchema);
  const deps = createMerchantServiceDependencies();
  const { merchantContext } = await requireMerchantSession(request, deps);
  const merchant = await updateMerchantProfile(merchantContext, body, deps);

  return jsonOk({ merchant }, requestId);
});

// 微信小程序 wx.request 不支持 PATCH。
export const PUT = PATCH;

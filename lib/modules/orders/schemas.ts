import { z } from "zod";

import { DELIVERY_METHODS } from "@/lib/db/schema/enums";

export const orderItemSchema = z.object({
  skuId: z.string().uuid(),
  quantity: z.number().int().min(1).max(99),
});

export const checkoutSchema = z.object({
  merchantId: z.string().uuid(),
  addressId: z.string().uuid(),
  deliveryMethod: z.enum(DELIVERY_METHODS),
  items: z.array(orderItemSchema).min(1),
  remark: z.string().trim().max(200).optional(),
});

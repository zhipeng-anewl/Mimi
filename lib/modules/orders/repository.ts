import { and, asc, count, desc, eq, inArray, lt, sql } from "drizzle-orm";

import { getDb } from "@/lib/db/client";
import {
  dormBuildings,
  inventoryReservations,
  merchantStaff,
  merchants,
  orderItems,
  orderStatusEvents,
  orders,
  productSkus,
  products,
  userAddresses,
  type DeliveryMethod,
  type DeliveryProvider,
  type OrderPaymentStatus,
  type OrderStatus,
} from "@/lib/db/schema";
import { DomainError } from "@/lib/shared/errors";

import type {
  MerchantRefundIntent,
  OrderAddressSnapshot,
  OrderDeliveryContext,
  OrderItemView,
  OrderMerchantSnapshot,
  OrderRecord,
  OrderRepository,
  OrderSkuRecord,
  OrderAddressContext,
  OrderMerchantContext,
} from "./types";

type OrderRow = typeof orders.$inferSelect;
type OrderItemRow = typeof orderItems.$inferSelect;

function mapItem(row: OrderItemRow): OrderItemView {
  return {
    id: row.id,
    productName: row.productNameSnapshot,
    skuName: row.skuNameSnapshot,
    unitPriceCents: row.unitPriceCents,
    quantity: row.quantity,
    lineTotalCents: row.lineTotalCents,
  };
}

function mapOrder(row: OrderRow, items: OrderItemView[]): OrderRecord {
  return {
    id: row.id,
    orderNo: row.orderNo,
    customerId: row.customerId,
    merchantId: row.merchantId,
    status: row.status as OrderStatus,
    paymentStatus: row.paymentStatus as OrderPaymentStatus,
    deliveryMethod: row.deliveryMethod as DeliveryMethod,
    deliveryProvider: row.deliveryProvider as DeliveryProvider,
    subtotalCents: row.subtotalCents,
    packFeeCents: row.packFeeCents,
    deliveryFeeCents: row.deliveryFeeCents,
    discountCents: row.discountCents,
    totalCents: row.totalCents,
    remark: row.remark,
    addressSnapshot: row.addressSnapshot as OrderAddressSnapshot,
    merchantSnapshot: row.merchantSnapshot as OrderMerchantSnapshot,
    etaMinAt: row.etaMinAt,
    etaMaxAt: row.etaMaxAt,
    paymentExpiresAt: row.paymentExpiresAt,
    acceptExpiresAt: row.acceptExpiresAt,
    createdAt: row.createdAt,
    items,
  };
}

function mapDeliveryContext(row: OrderRow): OrderDeliveryContext {
  const address = row.addressSnapshot as OrderAddressSnapshot;
  const merchant = row.merchantSnapshot as OrderMerchantSnapshot;

  return {
    orderId: row.id,
    orderNo: row.orderNo,
    status: row.status as OrderStatus,
    deliveryMethod: row.deliveryMethod as DeliveryMethod,
    deliveryProvider: row.deliveryProvider as DeliveryProvider,
    deliveryFeeCents: row.deliveryFeeCents,
    merchantId: row.merchantId,
    merchantName: merchant.name,
    pickupPointId: merchant.pickupPointId,
    buildingId: address.buildingId,
    buildingName: address.buildingName,
    floor: address.floor,
    room: address.room,
    contactName: address.contactName,
    contactPhoneMasked: `*******${address.phoneLast4}`,
    remark: row.remark,
  };
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "23505"
  );
}

async function loadItems(orderIds: readonly string[]): Promise<Map<string, OrderItemView[]>> {
  if (orderIds.length === 0) {
    return new Map();
  }

  const rows = await getDb()
    .select()
    .from(orderItems)
    .where(inArray(orderItems.orderId, orderIds))
    .orderBy(asc(orderItems.createdAt));

  const result = new Map<string, OrderItemView[]>();

  for (const row of rows) {
    const item = mapItem(row);
    const existing = result.get(row.orderId);

    if (existing === undefined) {
      result.set(row.orderId, [item]);
    } else {
      existing.push(item);
    }
  }

  return result;
}

async function loadOrder(
  customerId: string,
  orderId: string,
): Promise<OrderRecord | null> {
  const rows = await getDb()
    .select()
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.customerId, customerId)))
    .limit(1);
  const row = rows[0];

  if (row === undefined) {
    return null;
  }

  const items = await loadItems([row.id]);
  return mapOrder(row, items.get(row.id) ?? []);
}

export function createDrizzleOrderRepository(): OrderRepository {
  const repository: OrderRepository = {
    async findMerchant(merchantId) {
      const rows = await getDb()
        .select({
          id: merchants.id,
          name: merchants.name,
          pickupPointId: merchants.pickupPointId,
          prepMinutes: merchants.prepMinutes,
          minOrderCents: merchants.minOrderCents,
          packFeeCents: merchants.packFeeCents,
          supportsSelfDelivery: merchants.supportsSelfDelivery,
          supportsPlatformDelivery: merchants.supportsPlatformDelivery,
          status: merchants.status,
          acceptingOrders: merchants.acceptingOrders,
        })
        .from(merchants)
        .where(eq(merchants.id, merchantId))
        .limit(1);

      const row = rows[0];

      if (row === undefined) {
        return null;
      }

      // 只把可履约的商家交给下单服务；状态检查在 service 里给出明确错误。
      return {
        merchantId: row.id,
        name: row.name,
        pickupPointId: row.pickupPointId,
        prepMinutes: row.prepMinutes,
        minOrderCents: row.minOrderCents,
        packFeeCents: row.packFeeCents,
        supportsSelfDelivery: row.supportsSelfDelivery,
        supportsPlatformDelivery: row.supportsPlatformDelivery,
        status: row.status,
        acceptingOrders: row.acceptingOrders,
      } as OrderMerchantContext;
    },

    async findAddress(customerId, addressId) {
      const rows = await getDb()
        .select({
          address: userAddresses,
          building: dormBuildings,
        })
        .from(userAddresses)
        .innerJoin(dormBuildings, eq(userAddresses.buildingId, dormBuildings.id))
        .where(
          and(
            eq(userAddresses.id, addressId),
            eq(userAddresses.userId, customerId),
          ),
        )
        .limit(1);

      const row = rows[0];

      if (row === undefined) {
        return null;
      }

      return {
        addressId: row.address.id,
        buildingId: row.address.buildingId,
        buildingName: row.building.name,
        floor: row.address.floor,
        room: row.address.room,
        contactName: row.address.contactName,
        phoneCiphertext: row.address.phoneCiphertext,
        phoneIv: row.address.phoneIv,
        piiKeyVersion: row.address.piiKeyVersion,
        phoneLast4: row.address.phoneLast4,
        downstairsEnabled: row.building.downstairsEnabled,
        doorEnabled: row.building.doorEnabled,
        status: row.address.status,
        buildingStatus: row.building.status,
      } as OrderAddressContext;
    },

    async findSkus(merchantId, skuIds) {
      const rows = await getDb()
        .select({
          sku: productSkus,
          product: products,
        })
        .from(productSkus)
        .innerJoin(products, eq(productSkus.productId, products.id))
        .where(
          and(
            eq(products.merchantId, merchantId),
            inArray(productSkus.id, [...skuIds]),
          ),
        );

      return rows.map(
        (row): OrderSkuRecord => ({
          id: row.sku.id,
          productId: row.product.id,
          productName: row.product.name,
          productStatus: row.product.status,
          skuName: row.sku.name,
          priceCents: row.sku.priceCents,
          stockQuantity: row.sku.stockQuantity,
          reservedQuantity: row.sku.reservedQuantity,
          unlimitedStock: row.sku.unlimitedStock,
          skuStatus: row.sku.status,
        }),
      );
    },

    async findExistingOrder(customerId, clientRequestId) {
      const rows = await getDb()
        .select()
        .from(orders)
        .where(
          and(
            eq(orders.customerId, customerId),
            eq(orders.clientRequestId, clientRequestId),
          ),
        )
        .limit(1);
      const row = rows[0];

      if (row === undefined) {
        return null;
      }

      const items = await loadItems([row.id]);
      return mapOrder(row, items.get(row.id) ?? []);
    },

    async createOrder(input) {
      const db = getDb();
      let orderId: string | undefined;

      try {
        await db.transaction(async (tx) => {
          const inserted = await tx
            .insert(orders)
            .values({
              orderNo: input.orderNo,
              clientRequestId: input.clientRequestId,
              customerId: input.customerId,
              merchantId: input.merchant.merchantId,
              status: "pending_payment",
              paymentStatus: "unpaid",
              deliveryMethod: input.deliveryMethod,
              deliveryProvider: input.deliveryProvider,
              subtotalCents: input.subtotalCents,
              packFeeCents: input.packFeeCents,
              deliveryFeeCents: input.deliveryFeeCents,
              discountCents: input.discountCents,
              totalCents: input.totalCents,
              addressSnapshot: input.address,
              merchantSnapshot: input.merchant,
              contactSnapshotCiphertext: input.address.phoneCiphertext,
              contactSnapshotIv: input.address.phoneIv,
              contactSnapshotKeyVersion: input.address.piiKeyVersion,
              remark: input.remark,
              etaMinAt: input.etaMinAt,
              etaMaxAt: input.etaMaxAt,
              paymentExpiresAt: input.paymentExpiresAt,
            })
            .returning({ id: orders.id });

          orderId = inserted[0]?.id;

          const newOrderId = orderId;

          if (newOrderId === undefined) {
            throw new Error("订单创建失败");
          }

          await tx.insert(orderItems).values(
            input.items.map((item) => ({
              orderId: newOrderId,
              productId: item.productId,
              skuId: item.skuId,
              productNameSnapshot: item.productName,
              skuNameSnapshot: item.skuName,
              unitPriceCents: item.unitPriceCents,
              quantity: item.quantity,
              lineTotalCents: item.lineTotalCents,
            })),
          );

          for (const item of input.items) {
            if (item.unlimitedStock) {
              continue;
            }

            const updated = await tx
              .update(productSkus)
              .set({
                reservedQuantity: sql`${productSkus.reservedQuantity} + ${item.quantity}`,
                version: sql`${productSkus.version} + 1`,
                updatedAt: new Date(),
              })
              .where(
                and(
                  eq(productSkus.id, item.skuId),
                  eq(productSkus.status, "active"),
                  sql`${productSkus.stockQuantity} - ${productSkus.reservedQuantity} >= ${item.quantity}`,
                ),
              )
              .returning({ id: productSkus.id });

            if (updated.length === 0) {
              throw new DomainError(
                "STOCK_CHANGED",
                `${item.productName} ${item.skuName} 库存不足`,
                409,
              );
            }

            await tx.insert(inventoryReservations).values({
              orderId: newOrderId,
              skuId: item.skuId,
              quantity: item.quantity,
              status: "reserved",
              expiresAt: input.paymentExpiresAt,
            });
          }

          await tx.insert(orderStatusEvents).values({
            orderId: newOrderId,
            fromStatus: null,
            toStatus: "pending_payment",
            actorType: "customer",
            actorId: input.customerId,
            reasonCode: "order_created",
          });
        });
      } catch (error) {
        if (isUniqueViolation(error)) {
          const existing = await repository.findExistingOrder(
            input.customerId,
            input.clientRequestId,
          );

          if (existing !== null) {
            return existing;
          }
        }

        throw error;
      }

      if (orderId === undefined) {
        throw new Error("订单创建失败");
      }

      const order = await loadOrder(input.customerId, orderId);

      if (order === null) {
        throw new Error("订单创建后读取失败");
      }

      return order;
    },

    async findOrder(customerId, orderId) {
      return loadOrder(customerId, orderId);
    },

    async listOrders(customerId) {
      const rows = await getDb()
        .select()
        .from(orders)
        .where(eq(orders.customerId, customerId))
        .orderBy(desc(orders.createdAt))
        .limit(50);
      const itemsByOrder = await loadItems(rows.map((row) => row.id));

      return rows.map((row) => mapOrder(row, itemsByOrder.get(row.id) ?? []));
    },

    async cancelPendingOrder(customerId, orderId) {
      const db = getDb();

      await db.transaction(async (tx) => {
        const orderRows = await tx
          .select()
          .from(orders)
          .where(
            and(eq(orders.id, orderId), eq(orders.customerId, customerId)),
          )
          .for("update");
        const order = orderRows[0];

        if (order === undefined) {
          throw new DomainError("ORDER_NOT_FOUND", "订单不存在", 404);
        }

        if (order.status === "cancelled") {
          return;
        }

        if (order.status !== "pending_payment") {
          throw new DomainError(
            "ORDER_CANNOT_CANCEL",
            "当前订单状态不能由用户取消",
            409,
          );
        }

        await tx
          .update(orders)
          .set({
            status: "cancelled",
            cancelledAt: new Date(),
            version: sql`${orders.version} + 1`,
            updatedAt: new Date(),
          })
          .where(eq(orders.id, orderId));

        const reservations = await tx
          .select()
          .from(inventoryReservations)
          .where(
            and(
              eq(inventoryReservations.orderId, orderId),
              eq(inventoryReservations.status, "reserved"),
            ),
          )
          .for("update");

        for (const reservation of reservations) {
          await tx
            .update(productSkus)
            .set({
              reservedQuantity: sql`${productSkus.reservedQuantity} - ${reservation.quantity}`,
              version: sql`${productSkus.version} + 1`,
              updatedAt: new Date(),
            })
            .where(
              and(
                eq(productSkus.id, reservation.skuId),
                sql`${productSkus.reservedQuantity} >= ${reservation.quantity}`,
              ),
            );

          await tx
            .update(inventoryReservations)
            .set({ status: "released", updatedAt: new Date() })
            .where(eq(inventoryReservations.id, reservation.id));
        }

        await tx.insert(orderStatusEvents).values({
          orderId,
          fromStatus: "pending_payment",
          toStatus: "cancelled",
          actorType: "customer",
          actorId: customerId,
          reasonCode: "customer_cancelled",
        });
      });

      const order = await loadOrder(customerId, orderId);

      if (order === null) {
        throw new DomainError("ORDER_NOT_FOUND", "订单不存在", 404);
      }

      return order;
    },

    async cancelPaidOrderByCustomer(input) {
      const db = getDb();
      let refundAmountCents = 0;

      await db.transaction(async (tx) => {
        const rows = await tx
          .select()
          .from(orders)
          .where(
            and(
              eq(orders.id, input.orderId),
              eq(orders.customerId, input.customerId),
            ),
          )
          .for("update");
        const order = rows[0];

        if (order === undefined) {
          throw new DomainError("ORDER_NOT_FOUND", "订单不存在", 404);
        }

        if (order.status === "cancelled") {
          return;
        }

        // 仅允许商家接单前取消；制作中及之后需走售后协商流程。
        if (order.status !== "pending_acceptance") {
          throw new DomainError(
            "ORDER_CANNOT_CANCEL",
            "当前订单状态不能由用户取消",
            409,
          );
        }

        refundAmountCents = order.totalCents - order.refundedCents;

        await tx
          .update(orders)
          .set({
            status: "cancelled",
            cancelledAt: input.now,
            version: sql`${orders.version} + 1`,
            updatedAt: input.now,
          })
          .where(eq(orders.id, input.orderId));

        const reservations = await tx
          .select()
          .from(inventoryReservations)
          .where(
            and(
              eq(inventoryReservations.orderId, input.orderId),
              eq(inventoryReservations.status, "consumed"),
            ),
          )
          .for("update");

        for (const reservation of reservations) {
          await tx
            .update(productSkus)
            .set({
              stockQuantity: sql`${productSkus.stockQuantity} + ${reservation.quantity}`,
              version: sql`${productSkus.version} + 1`,
              updatedAt: input.now,
            })
            .where(eq(productSkus.id, reservation.skuId));

          await tx
            .update(inventoryReservations)
            .set({ status: "restored", updatedAt: input.now })
            .where(eq(inventoryReservations.id, reservation.id));
        }

        await tx.insert(orderStatusEvents).values({
          orderId: input.orderId,
          fromStatus: "pending_acceptance",
          toStatus: "cancelled",
          actorType: "customer",
          actorId: input.customerId,
          reasonCode: "customer_cancelled",
          reasonText: input.reason,
        });
      });

      const order = await loadOrder(input.customerId, input.orderId);

      if (order === null) {
        throw new DomainError("ORDER_NOT_FOUND", "订单不存在", 404);
      }

      return { order, refundAmountCents };
    },

    async getPaymentContext(orderId) {
      const rows = await getDb()
        .select()
        .from(orders)
        .where(eq(orders.id, orderId))
        .limit(1);
      const row = rows[0];

      if (row === undefined) {
        return null;
      }

      return {
        orderId: row.id,
        orderNo: row.orderNo,
        status: row.status as OrderStatus,
        paymentStatus: row.paymentStatus as OrderPaymentStatus,
        totalCents: row.totalCents,
        refundedCents: row.refundedCents,
        customerId: row.customerId,
        merchantId: row.merchantId,
        paymentExpiresAt: row.paymentExpiresAt,
        acceptExpiresAt: row.acceptExpiresAt,
      };
    },

    async confirmPaymentSuccess(input) {
      const db = getDb();
      let kind: "advanced" | "late" | "duplicate" = "late";
      let customerId = "";

      await db.transaction(async (tx) => {
        const rows = await tx
          .select()
          .from(orders)
          .where(eq(orders.id, input.orderId))
          .for("update");
        const order = rows[0];

        if (order === undefined) {
          throw new DomainError("ORDER_NOT_FOUND", "订单不存在", 404);
        }

        customerId = order.customerId;

        if (order.status === "pending_payment") {
          kind = "advanced";

          await tx
            .update(orders)
            .set({
              status: "pending_acceptance",
              paymentStatus: "paid",
              acceptExpiresAt: input.acceptExpiresAt,
              version: sql`${orders.version} + 1`,
              updatedAt: new Date(),
            })
            .where(eq(orders.id, input.orderId));

          const reservations = await tx
            .select()
            .from(inventoryReservations)
            .where(
              and(
                eq(inventoryReservations.orderId, input.orderId),
                eq(inventoryReservations.status, "reserved"),
              ),
            )
            .for("update");

          for (const reservation of reservations) {
            const updated = await tx
              .update(productSkus)
              .set({
                stockQuantity: sql`${productSkus.stockQuantity} - ${reservation.quantity}`,
                reservedQuantity: sql`${productSkus.reservedQuantity} - ${reservation.quantity}`,
                version: sql`${productSkus.version} + 1`,
                updatedAt: new Date(),
              })
              .where(
                and(
                  eq(productSkus.id, reservation.skuId),
                  sql`${productSkus.reservedQuantity} >= ${reservation.quantity}`,
                  sql`${productSkus.stockQuantity} >= ${reservation.quantity}`,
                ),
              )
              .returning({ id: productSkus.id });

            if (updated.length === 0) {
              throw new DomainError(
                "STOCK_CHANGED",
                "支付确认时库存不足，进入人工处理",
                409,
              );
            }

            await tx
              .update(inventoryReservations)
              .set({ status: "consumed", updatedAt: new Date() })
              .where(eq(inventoryReservations.id, reservation.id));
          }

          await tx.insert(orderStatusEvents).values({
            orderId: input.orderId,
            fromStatus: "pending_payment",
            toStatus: "pending_acceptance",
            actorType: "payment_provider",
            reasonCode: "payment_succeeded",
            metadata: {
              providerTransactionId: input.providerTransactionId,
              paidAt: input.paidAt.toISOString(),
            },
          });
        } else if (order.paymentStatus === "paid") {
          kind = "duplicate";
        } else {
          kind = "late";
        }
      });

      const order = await loadOrder(customerId, input.orderId);

      if (order === null) {
        throw new DomainError("ORDER_NOT_FOUND", "订单不存在", 404);
      }

      return { kind, order };
    },

    async acceptMerchantOrder(input) {
      const db = getDb();
      let customerId = "";

      await db.transaction(async (tx) => {
        const rows = await tx
          .select()
          .from(orders)
          .where(eq(orders.id, input.orderId))
          .for("update");
        const order = rows[0];

        if (order === undefined || order.merchantId !== input.merchantId) {
          throw new DomainError("ORDER_NOT_FOUND", "订单不存在", 404);
        }

        customerId = order.customerId;

        if (order.status !== "pending_acceptance") {
          throw new DomainError(
            "STATE_CONFLICT",
            "订单当前状态不能接单",
            409,
          );
        }

        if (
          order.acceptExpiresAt !== null &&
          order.acceptExpiresAt <= input.now
        ) {
          throw new DomainError(
            "ORDER_ACCEPT_EXPIRED",
            "订单已超过接单时限",
            409,
          );
        }

        await tx
          .update(orders)
          .set({
            status: "preparing",
            acceptedAt: input.now,
            version: sql`${orders.version} + 1`,
            updatedAt: input.now,
          })
          .where(eq(orders.id, input.orderId));

        await tx.insert(orderStatusEvents).values({
          orderId: input.orderId,
          fromStatus: "pending_acceptance",
          toStatus: "preparing",
          actorType: "merchant",
          actorId: input.merchantId,
          reasonCode: "merchant_accepted",
        });
      });

      const order = await loadOrder(customerId, input.orderId);

      if (order === null) {
        throw new DomainError("ORDER_NOT_FOUND", "订单不存在", 404);
      }

      return order;
    },

    async rejectMerchantOrder(input) {
      const db = getDb();
      let customerId = "";
      let refundAmountCents = 0;

      await db.transaction(async (tx) => {
        const rows = await tx
          .select()
          .from(orders)
          .where(eq(orders.id, input.orderId))
          .for("update");
        const order = rows[0];

        if (order === undefined || order.merchantId !== input.merchantId) {
          throw new DomainError("ORDER_NOT_FOUND", "订单不存在", 404);
        }

        customerId = order.customerId;

        if (order.status !== "pending_acceptance") {
          throw new DomainError(
            "STATE_CONFLICT",
            "订单当前状态不能拒单",
            409,
          );
        }

        refundAmountCents = order.totalCents - order.refundedCents;

        await tx
          .update(orders)
          .set({
            status: "cancelled",
            cancelledAt: input.now,
            version: sql`${orders.version} + 1`,
            updatedAt: input.now,
          })
          .where(eq(orders.id, input.orderId));

        const reservations = await tx
          .select()
          .from(inventoryReservations)
          .where(
            and(
              eq(inventoryReservations.orderId, input.orderId),
              eq(inventoryReservations.status, "consumed"),
            ),
          )
          .for("update");

        for (const reservation of reservations) {
          await tx
            .update(productSkus)
            .set({
              stockQuantity: sql`${productSkus.stockQuantity} + ${reservation.quantity}`,
              version: sql`${productSkus.version} + 1`,
              updatedAt: input.now,
            })
            .where(eq(productSkus.id, reservation.skuId));

          await tx
            .update(inventoryReservations)
            .set({ status: "restored", updatedAt: input.now })
            .where(eq(inventoryReservations.id, reservation.id));
        }

        await tx.insert(orderStatusEvents).values({
          orderId: input.orderId,
          fromStatus: "pending_acceptance",
          toStatus: "cancelled",
          actorType: "merchant",
          actorId: input.merchantId,
          reasonCode: "merchant_rejected",
          reasonText: input.reason,
        });
      });

      const order = await loadOrder(customerId, input.orderId);

      if (order === null) {
        throw new DomainError("ORDER_NOT_FOUND", "订单不存在", 404);
      }

      return { order, refundAmountCents };
    },

    async markRefunded(orderId, amountCents) {
      const db = getDb();

      await db.transaction(async (tx) => {
        const rows = await tx
          .select()
          .from(orders)
          .where(eq(orders.id, orderId))
          .for("update");
        const order = rows[0];

        if (order === undefined) {
          throw new DomainError("ORDER_NOT_FOUND", "订单不存在", 404);
        }

        const refunded = Math.min(
          order.totalCents,
          order.refundedCents + amountCents,
        );

        await tx
          .update(orders)
          .set({
            refundedCents: refunded,
            paymentStatus: refunded >= order.totalCents ? "refunded" : "refunding",
            version: sql`${orders.version} + 1`,
            updatedAt: new Date(),
          })
          .where(eq(orders.id, orderId));
      });
    },

    async listMerchantOrders(merchantId, status) {
      const rows = await getDb()
        .select()
        .from(orders)
        .where(
          status === null
            ? eq(orders.merchantId, merchantId)
            : and(eq(orders.merchantId, merchantId), eq(orders.status, status)),
        )
        .orderBy(desc(orders.createdAt))
        .limit(50);
      const itemsByOrder = await loadItems(rows.map((row) => row.id));

      return rows.map((row) => mapOrder(row, itemsByOrder.get(row.id) ?? []));
    },

    async getMerchantOrder(merchantId, orderId) {
      const rows = await getDb()
        .select()
        .from(orders)
        .where(and(eq(orders.id, orderId), eq(orders.merchantId, merchantId)))
        .limit(1);
      const row = rows[0];

      if (row === undefined) {
        return null;
      }

      const items = await loadItems([row.id]);
      return mapOrder(row, items.get(row.id) ?? []);
    },

    async countMerchantPendingAcceptance(merchantId) {
      const rows = await getDb()
        .select({ value: count() })
        .from(orders)
        .where(
          and(
            eq(orders.merchantId, merchantId),
            eq(orders.status, "pending_acceptance"),
          ),
        );

      return Number(rows[0]?.value ?? 0);
    },

    async getMerchantDailyStats(merchantId) {
      const rows = await getDb()
        .select({
          todayOrderCount: sql<number>`count(*)::int`,
          todayRevenueCents: sql<number>`coalesce(sum(case when ${orders.paymentStatus} = 'paid' then ${orders.totalCents} - ${orders.refundedCents} else 0 end), 0)::bigint`,
        })
        .from(orders)
        .where(
          and(
            eq(orders.merchantId, merchantId),
            sql`(${orders.createdAt} at time zone 'Asia/Shanghai')::date = (now() at time zone 'Asia/Shanghai')::date`,
          ),
        );
      const row = rows[0];

      return {
        todayOrderCount: Number(row?.todayOrderCount ?? 0),
        todayRevenueCents: Number(row?.todayRevenueCents ?? 0),
      };
    },

    async listMerchantStaffUserIds(merchantId) {
      const rows = await getDb()
        .select({ userId: merchantStaff.userId })
        .from(merchantStaff)
        .where(
          and(
            eq(merchantStaff.merchantId, merchantId),
            eq(merchantStaff.status, "active"),
          ),
        );

      return rows.map((row) => row.userId);
    },

    async expirePendingPayments(now, limit) {
      const db = getDb();
      const expired: { id: string; customerId: string }[] = [];

      await db.transaction(async (tx) => {
        const rows = await tx
          .select()
          .from(orders)
          .where(
            and(
              eq(orders.status, "pending_payment"),
              lt(orders.paymentExpiresAt, now),
            ),
          )
          .orderBy(asc(orders.paymentExpiresAt))
          .limit(limit)
          .for("update", { skipLocked: true });

        for (const order of rows) {
          await tx
            .update(orders)
            .set({
              status: "cancelled",
              cancelledAt: now,
              version: sql`${orders.version} + 1`,
              updatedAt: now,
            })
            .where(eq(orders.id, order.id));

          const reservations = await tx
            .select()
            .from(inventoryReservations)
            .where(
              and(
                eq(inventoryReservations.orderId, order.id),
                eq(inventoryReservations.status, "reserved"),
              ),
            )
            .for("update");

          for (const reservation of reservations) {
            await tx
              .update(productSkus)
              .set({
                reservedQuantity: sql`${productSkus.reservedQuantity} - ${reservation.quantity}`,
                version: sql`${productSkus.version} + 1`,
                updatedAt: now,
              })
              .where(
                and(
                  eq(productSkus.id, reservation.skuId),
                  sql`${productSkus.reservedQuantity} >= ${reservation.quantity}`,
                ),
              );

            await tx
              .update(inventoryReservations)
              .set({ status: "released", updatedAt: now })
              .where(eq(inventoryReservations.id, reservation.id));
          }

          await tx.insert(orderStatusEvents).values({
            orderId: order.id,
            fromStatus: "pending_payment",
            toStatus: "cancelled",
            actorType: "system",
            reasonCode: "payment_timeout",
          });

          expired.push({ id: order.id, customerId: order.customerId });
        }
      });

      const result: OrderRecord[] = [];

      for (const entry of expired) {
        const order = await loadOrder(entry.customerId, entry.id);

        if (order !== null) {
          result.push(order);
        }
      }

      return result;
    },

    async expireAcceptances(now, limit) {
      const db = getDb();
      const intents: MerchantRefundIntent[] = [];

      await db.transaction(async (tx) => {
        const rows = await tx
          .select()
          .from(orders)
          .where(
            and(
              eq(orders.status, "pending_acceptance"),
              lt(orders.acceptExpiresAt, now),
            ),
          )
          .orderBy(asc(orders.acceptExpiresAt))
          .limit(limit)
          .for("update", { skipLocked: true });

        for (const order of rows) {
          await tx
            .update(orders)
            .set({
              status: "cancelled",
              cancelledAt: now,
              version: sql`${orders.version} + 1`,
              updatedAt: now,
            })
            .where(eq(orders.id, order.id));

          const reservations = await tx
            .select()
            .from(inventoryReservations)
            .where(
              and(
                eq(inventoryReservations.orderId, order.id),
                eq(inventoryReservations.status, "consumed"),
              ),
            )
            .for("update");

          for (const reservation of reservations) {
            await tx
              .update(productSkus)
              .set({
                stockQuantity: sql`${productSkus.stockQuantity} + ${reservation.quantity}`,
                version: sql`${productSkus.version} + 1`,
                updatedAt: now,
              })
              .where(eq(productSkus.id, reservation.skuId));

            await tx
              .update(inventoryReservations)
              .set({ status: "restored", updatedAt: now })
              .where(eq(inventoryReservations.id, reservation.id));
          }

          await tx.insert(orderStatusEvents).values({
            orderId: order.id,
            fromStatus: "pending_acceptance",
            toStatus: "cancelled",
            actorType: "system",
            reasonCode: "accept_timeout",
          });

          intents.push({
            orderId: order.id,
            amountCents: order.totalCents - order.refundedCents,
          });
        }
      });

      return intents;
    },

    async getDeliveryContext(orderId) {
      const rows = await getDb()
        .select()
        .from(orders)
        .where(eq(orders.id, orderId))
        .limit(1);
      const row = rows[0];

      return row === undefined ? null : mapDeliveryContext(row);
    },

    async getDeliveryContexts(orderIds) {
      if (orderIds.length === 0) {
        return [];
      }

      const rows = await getDb()
        .select()
        .from(orders)
        .where(inArray(orders.id, orderIds));

      return rows.map(mapDeliveryContext);
    },

    async transitionOrder(input) {
      const db = getDb();
      let applied = false;

      await db.transaction(async (tx) => {
        const setValues: {
          status: OrderStatus;
          version: ReturnType<typeof sql>;
          updatedAt: Date;
          readyAt?: Date;
          deliveringAt?: Date;
          completedAt?: Date;
          cancelledAt?: Date;
        } = {
          status: input.nextStatus,
          version: sql`${orders.version} + 1`,
          updatedAt: new Date(),
        };

        if (input.set?.readyAt !== undefined) setValues.readyAt = input.set.readyAt;
        if (input.set?.deliveringAt !== undefined) {
          setValues.deliveringAt = input.set.deliveringAt;
        }
        if (input.set?.completedAt !== undefined) {
          setValues.completedAt = input.set.completedAt;
        }
        if (input.set?.cancelledAt !== undefined) {
          setValues.cancelledAt = input.set.cancelledAt;
        }

        const updated = await tx
          .update(orders)
          .set(setValues)
          .where(
            and(
              eq(orders.id, input.orderId),
              eq(orders.status, input.expectedStatus),
            ),
          )
          .returning({ id: orders.id });

        if (updated.length === 0) {
          return;
        }

        applied = true;

        await tx.insert(orderStatusEvents).values({
          orderId: input.orderId,
          fromStatus: input.expectedStatus,
          toStatus: input.nextStatus,
          actorType: input.actorType,
          actorId: input.actorId,
          reasonCode: input.reasonCode,
          reasonText: input.reasonText ?? null,
        });
      });

      return applied;
    },
  };

  return repository;
}

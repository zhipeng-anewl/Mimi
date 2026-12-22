import { and, desc, eq, inArray, lt, max, sql } from "drizzle-orm";

import { getDb } from "@/lib/db/client";
import {
  paymentExceptions,
  paymentTransactions,
  refundTransactions,
  type PaymentExceptionStatus,
  type PaymentExceptionType,
  type PaymentTransactionStatus,
  type RefundTransactionStatus,
} from "@/lib/db/schema";

import type {
  PaymentExceptionRecord,
  PaymentTransactionRecord,
  PaymentsRepository,
  RefundTransactionRecord,
} from "./types";

type PaymentRow = typeof paymentTransactions.$inferSelect;
type RefundRow = typeof refundTransactions.$inferSelect;
type ExceptionRow = typeof paymentExceptions.$inferSelect;

function mapPayment(row: PaymentRow): PaymentTransactionRecord {
  return {
    id: row.id,
    orderId: row.orderId,
    attemptNo: row.attemptNo,
    spMchId: row.spMchId,
    subMchId: row.subMchId,
    appId: row.appId,
    outTradeNo: row.outTradeNo,
    providerTransactionId: row.providerTransactionId,
    amountCents: row.amountCents,
    currency: row.currency,
    payerOpenid: row.payerOpenid,
    status: row.status as PaymentTransactionStatus,
    prepayId: row.prepayId,
    prepayExpiresAt: row.prepayExpiresAt,
    paidAt: row.paidAt,
    createdAt: row.createdAt,
  };
}

function mapRefund(row: RefundRow): RefundTransactionRecord {
  return {
    id: row.id,
    orderId: row.orderId,
    paymentTransactionId: row.paymentTransactionId,
    outRefundNo: row.outRefundNo,
    amountCents: row.amountCents,
    status: row.status as RefundTransactionStatus,
    reasonCode: row.reasonCode,
  };
}

function mapException(row: ExceptionRow): PaymentExceptionRecord {
  return {
    id: row.id,
    orderId: row.orderId,
    type: row.type as PaymentExceptionType,
    status: row.status as PaymentExceptionStatus,
  };
}

export function createDrizzlePaymentsRepository(): PaymentsRepository {
  return {
    async findActiveByOrder(orderId) {
      const rows = await getDb()
        .select()
        .from(paymentTransactions)
        .where(
          and(
            eq(paymentTransactions.orderId, orderId),
            inArray(paymentTransactions.status, ["created", "pending", "paid"]),
          ),
        )
        .limit(1);

      const row = rows[0];
      return row === undefined ? null : mapPayment(row);
    },

    async findByOutTradeNo(outTradeNo) {
      const rows = await getDb()
        .select()
        .from(paymentTransactions)
        .where(eq(paymentTransactions.outTradeNo, outTradeNo))
        .limit(1);

      const row = rows[0];
      return row === undefined ? null : mapPayment(row);
    },

    async findById(id) {
      const rows = await getDb()
        .select()
        .from(paymentTransactions)
        .where(eq(paymentTransactions.id, id))
        .limit(1);

      const row = rows[0];
      return row === undefined ? null : mapPayment(row);
    },

    async nextAttemptNo(orderId) {
      const rows = await getDb()
        .select({ value: max(paymentTransactions.attemptNo) })
        .from(paymentTransactions)
        .where(eq(paymentTransactions.orderId, orderId));

      return Number(rows[0]?.value ?? 0) + 1;
    },

    async create(input) {
      const rows = await getDb()
        .insert(paymentTransactions)
        .values({
          orderId: input.orderId,
          attemptNo: input.attemptNo,
          spMchId: input.spMchId,
          subMchId: input.subMchId,
          appId: input.appId,
          outTradeNo: input.outTradeNo,
          amountCents: input.amountCents,
          currency: input.currency,
          payerOpenid: input.payerOpenid,
          status: "created",
        })
        .returning();

      const row = rows[0];

      if (row === undefined) {
        throw new Error("支付单创建失败");
      }

      return mapPayment(row);
    },

    async attachPrepay(id, input) {
      await getDb()
        .update(paymentTransactions)
        .set({
          prepayId: input.prepayId,
          prepayExpiresAt: input.prepayExpiresAt,
          status: "pending",
          updatedAt: new Date(),
        })
        .where(eq(paymentTransactions.id, id));
    },

    async markPaid(id, input) {
      const rows = await getDb()
        .update(paymentTransactions)
        .set({
          status: "paid",
          providerTransactionId: input.providerTransactionId,
          paidAt: input.paidAt,
          providerStatus: input.providerStatus,
          rawPayloadHash: input.rawPayloadHash,
          callbackReceivedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(paymentTransactions.id, id),
            inArray(paymentTransactions.status, ["created", "pending"]),
          ),
        )
        .returning({ id: paymentTransactions.id });

      return rows.length > 0;
    },

    async close(id) {
      await getDb()
        .update(paymentTransactions)
        .set({ status: "closed", updatedAt: new Date() })
        .where(
          and(
            eq(paymentTransactions.id, id),
            inArray(paymentTransactions.status, ["created", "pending"]),
          ),
        );
    },

    async listStalePending(before, limit) {
      const rows = await getDb()
        .select()
        .from(paymentTransactions)
        .where(
          and(
            inArray(paymentTransactions.status, ["created", "pending"]),
            lt(paymentTransactions.createdAt, before),
          ),
        )
        .orderBy(desc(paymentTransactions.createdAt))
        .limit(limit);

      return rows.map(mapPayment);
    },

    async sumActiveRefunds(paymentTransactionId) {
      const rows = await getDb()
        .select({
          total: sql<number>`coalesce(sum(${refundTransactions.amountCents}), 0)`,
        })
        .from(refundTransactions)
        .where(
          and(
            eq(refundTransactions.paymentTransactionId, paymentTransactionId),
            inArray(refundTransactions.status, ["processing", "succeeded"]),
          ),
        );

      return Number(rows[0]?.total ?? 0);
    },

    async createRefund(input) {
      const rows = await getDb()
        .insert(refundTransactions)
        .values({
          orderId: input.orderId,
          paymentTransactionId: input.paymentTransactionId,
          outRefundNo: input.outRefundNo,
          amountCents: input.amountCents,
          currency: "CNY",
          reasonCode: input.reasonCode,
          reasonText: input.reasonText,
          requestedByType: input.requestedByType,
          requestedById: input.requestedById,
          status: "created",
        })
        .returning();

      const row = rows[0];

      if (row === undefined) {
        throw new Error("退款单创建失败");
      }

      return mapRefund(row);
    },

    async findRefundByOutRefundNo(outRefundNo) {
      const rows = await getDb()
        .select()
        .from(refundTransactions)
        .where(eq(refundTransactions.outRefundNo, outRefundNo))
        .limit(1);

      const row = rows[0];
      return row === undefined ? null : mapRefund(row);
    },

    async markRefund(id, input) {
      await getDb()
        .update(refundTransactions)
        .set({
          status: input.status,
          providerRefundId: input.providerRefundId,
          failureCode: input.failureCode,
          failureReason: input.failureReason,
          succeededAt: input.succeededAt,
          callbackReceivedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(refundTransactions.id, id));
    },

    async findOpenException(orderId, type) {
      const rows = await getDb()
        .select()
        .from(paymentExceptions)
        .where(
          and(
            eq(paymentExceptions.orderId, orderId),
            eq(paymentExceptions.type, type),
            inArray(paymentExceptions.status, ["open", "auto_refunding"]),
          ),
        )
        .limit(1);

      const row = rows[0];
      return row === undefined ? null : mapException(row);
    },

    async createException(input) {
      const rows = await getDb()
        .insert(paymentExceptions)
        .values({
          orderId: input.orderId,
          paymentTransactionId: input.paymentTransactionId,
          type: input.type,
          status: input.status,
          detail: input.detail,
          autoRefundId: input.autoRefundId,
        })
        .returning();

      const row = rows[0];

      if (row === undefined) {
        throw new Error("支付异常记录创建失败");
      }

      return mapException(row);
    },
  };
}

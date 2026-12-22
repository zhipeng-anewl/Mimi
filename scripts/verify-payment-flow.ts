/**
 * 开发环境支付闭环验证脚本（模拟支付适配器）。
 * 创建临时用户/商家/订单，跑通：下单→模拟支付→待接单→商家接单/拒单→迟到支付自动退款，
 * 结束后清理全部临时数据。不用于生产。
 *
 * 运行：pnpm exec tsx scripts/verify-payment-flow.ts  （需 pnpm dev 已启动）
 */
import { createHash, randomBytes, randomUUID } from "node:crypto";

import { eq, inArray } from "drizzle-orm";

import { closeDb, getDb } from "../lib/db/client";
import {
  dormBuildings,
  dormZones,
  inventoryReservations,
  merchantStaff,
  merchants,
  orderItems,
  orderStatusEvents,
  orders,
  paymentExceptions,
  paymentTransactions,
  productSkus,
  products,
  refundTransactions,
  userAddresses,
  userRoles,
  userSessions,
  users,
} from "../lib/db/schema";
import { encryptSecret, loadPiiKeyring } from "../lib/modules/privacy/secret-box";

const BASE = process.env.VERIFY_BASE_URL ?? "http://127.0.0.1:3000";

interface OrderLike {
  id: string;
  status: string;
  paymentStatus: string;
}

interface Envelope {
  data?: {
    order?: OrderLike;
    orders?: OrderLike[];
    intent?: { mode: string; paymentId: string };
    outcome?: string;
    refund?: { status: string } | null;
  };
  error?: { code?: string; message?: string };
}

function newSessionToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString("base64url");
  return {
    token,
    hash: createHash("sha256").update(token).digest("hex"),
  };
}

async function api(
  method: string,
  path: string,
  opts: { token?: string; body?: unknown; headers?: Record<string, string> } = {},
): Promise<{ status: number; json: Envelope }> {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      "content-type": "application/json",
      ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
      ...(opts.headers ?? {}),
    },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  const text = await res.text();
  let json: Envelope = {};
  try {
    json = JSON.parse(text) as Envelope;
  } catch {
    json = {};
  }
  return { status: res.status, json };
}

function assert(cond: unknown, message: string): asserts cond {
  if (!cond) {
    throw new Error(`ASSERT FAILED: ${message}`);
  }
}

async function main(): Promise<void> {
  const db = getDb();
  const keyring = loadPiiKeyring();
  const enc = encryptSecret("13800138000", keyring);
  const ids = {
    customer: randomUUID(),
    merchantOwner: randomUUID(),
    merchant: randomUUID(),
    product: randomUUID(),
    sku: randomUUID(),
    address: randomUUID(),
  };
  const customerSession = newSessionToken();
  const merchantSession = newSessionToken();
  const createdOrderIds: string[] = [];

  try {
    const zone = await db
      .select({ id: dormZones.id })
      .from(dormZones)
      .where(eq(dormZones.status, "active"))
      .limit(1);
    const building = await db
      .select({ id: dormBuildings.id })
      .from(dormBuildings)
      .where(eq(dormBuildings.name, "4栋"))
      .limit(1);
    assert(zone[0] && building[0], "need active zone + building 4栋 (run pnpm seed:area)");

    await db.insert(users).values([
      { id: ids.customer, displayName: "支付验证顾客" },
      { id: ids.merchantOwner, displayName: "支付验证店主" },
    ]);
    await db.insert(userRoles).values([
      { userId: ids.customer, role: "customer", status: "active", approvedAt: new Date() },
      { userId: ids.merchantOwner, role: "merchant", status: "active", approvedAt: new Date() },
    ]);
    await db.insert(userSessions).values([
      {
        userId: ids.customer,
        tokenHash: customerSession.hash,
        activeRole: "customer",
        client: "mini_program",
        expiresAt: new Date(Date.now() + 3600_000),
      },
      {
        userId: ids.merchantOwner,
        tokenHash: merchantSession.hash,
        activeRole: "merchant",
        client: "mini_program",
        expiresAt: new Date(Date.now() + 3600_000),
      },
    ]);
    await db.insert(userAddresses).values({
      id: ids.address,
      userId: ids.customer,
      buildingId: building[0].id,
      floor: 7,
      room: "714",
      contactName: "支付验证顾客",
      phoneCiphertext: enc.ciphertext,
      phoneIv: enc.iv,
      piiKeyVersion: enc.keyVersion,
      phoneLast4: "8000",
      isDefault: true,
      status: "active",
    });
    await db.insert(merchants).values({
      id: ids.merchant,
      zoneId: zone[0].id,
      name: `支付验证店铺-${ids.merchant.slice(0, 6)}`,
      status: "active",
      acceptingOrders: true,
      prepMinutes: 10,
      minOrderCents: 0,
      packFeeCents: 100,
      supportsPlatformDelivery: true,
      contactPhoneCiphertext: enc.ciphertext,
      contactPhoneIv: enc.iv,
      piiKeyVersion: enc.keyVersion,
      contactPhoneLast4: "8000",
    });
    await db.insert(merchantStaff).values({
      merchantId: ids.merchant,
      userId: ids.merchantOwner,
      role: "owner",
      status: "active",
    });
    await db.insert(products).values({
      id: ids.product,
      merchantId: ids.merchant,
      name: "验证套餐",
      status: "active",
    });
    await db.insert(productSkus).values({
      id: ids.sku,
      productId: ids.product,
      name: "默认",
      priceCents: 1500,
      stockQuantity: 50,
      reservedQuantity: 0,
      unlimitedStock: false,
      status: "active",
    });

    const checkout = {
      merchantId: ids.merchant,
      addressId: ids.address,
      deliveryMethod: "downstairs",
      items: [{ skuId: ids.sku, quantity: 2 }],
    };

    // flow 1: pay -> pending_acceptance -> merchant accept
    let r = await api("POST", "/api/v1/orders", {
      token: customerSession.token,
      body: checkout,
      headers: { "idempotency-key": `verify-${randomUUID()}` },
    });
    assert(r.status === 200 && r.json.data?.order, `create order1: ${r.status}`);
    const order1 = r.json.data.order;
    createdOrderIds.push(order1.id);
    assert(order1.status === "pending_payment", "order1 pending_payment");

    r = await api("POST", `/api/v1/orders/${order1.id}/payment-intents`, {
      token: customerSession.token,
    });
    assert(r.status === 200 && r.json.data?.intent, `intent1: ${r.status}`);
    const intent1 = r.json.data.intent;
    assert(intent1.mode === "simulation", "dev adapter should be simulation");

    r = await api("POST", `/api/v1/dev/payments/${intent1.paymentId}/simulate`, {
      token: customerSession.token,
    });
    assert(r.json.data?.outcome === "advanced", `simulate1: ${JSON.stringify(r.json)}`);

    r = await api("GET", `/api/v1/orders/${order1.id}`, { token: customerSession.token });
    assert(r.json.data?.order?.status === "pending_acceptance", "order1 -> pending_acceptance");
    assert(r.json.data?.order?.paymentStatus === "paid", "order1 paid");

    r = await api("GET", "/api/v1/merchant/orders?status=pending_acceptance", {
      token: merchantSession.token,
    });
    assert(
      (r.json.data?.orders ?? []).some((o) => o.id === order1.id),
      "merchant sees pending order1",
    );

    r = await api("POST", `/api/v1/merchant/orders/${order1.id}/accept`, {
      token: merchantSession.token,
    });
    assert(r.json.data?.order?.status === "preparing", `accept1: ${JSON.stringify(r.json)}`);
    console.log("flow1 OK: pay -> pending_acceptance -> accept -> preparing");

    // flow 2: pay -> merchant reject -> cancelled + refund + stock restored
    r = await api("POST", "/api/v1/orders", {
      token: customerSession.token,
      body: checkout,
      headers: { "idempotency-key": `verify-${randomUUID()}` },
    });
    assert(r.json.data?.order, "create order2");
    const order2 = r.json.data.order;
    createdOrderIds.push(order2.id);
    r = await api("POST", `/api/v1/orders/${order2.id}/payment-intents`, { token: customerSession.token });
    assert(r.json.data?.intent, "intent2");
    const intent2 = r.json.data.intent;
    r = await api("POST", `/api/v1/dev/payments/${intent2.paymentId}/simulate`, { token: customerSession.token });
    assert(r.json.data?.outcome === "advanced", "simulate2 advanced");

    const stockBefore = (
      await db.select().from(productSkus).where(eq(productSkus.id, ids.sku))
    )[0];
    assert(stockBefore, "stockBefore exists");

    r = await api("POST", `/api/v1/merchant/orders/${order2.id}/reject`, {
      token: merchantSession.token,
      body: { reason: "验证拒单" },
    });
    assert(r.status === 200, `reject2: ${r.status}`);
    assert(r.json.data?.order?.status === "cancelled", "order2 cancelled");
    assert(r.json.data?.refund?.status === "succeeded", "refund2 succeeded");

    const stockAfter = (
      await db.select().from(productSkus).where(eq(productSkus.id, ids.sku))
    )[0];
    assert(stockAfter, "stockAfter exists");
    assert(
      stockAfter.stockQuantity === stockBefore.stockQuantity + 2,
      `stock restored after reject: ${stockBefore.stockQuantity} -> ${stockAfter.stockQuantity}`,
    );
    console.log("flow2 OK: reject -> cancelled + refund succeeded + stock restored");

    // flow 3: late payment (cancel then pay) -> auto refund + exception
    r = await api("POST", "/api/v1/orders", {
      token: customerSession.token,
      body: checkout,
      headers: { "idempotency-key": `verify-${randomUUID()}` },
    });
    assert(r.json.data?.order, "create order3");
    const order3 = r.json.data.order;
    createdOrderIds.push(order3.id);
    r = await api("POST", `/api/v1/orders/${order3.id}/payment-intents`, { token: customerSession.token });
    assert(r.json.data?.intent, "intent3");
    const intent3 = r.json.data.intent;
    r = await api("POST", `/api/v1/orders/${order3.id}/cancel`, { token: customerSession.token });
    assert(r.json.data?.order?.status === "cancelled", "order3 cancelled before pay");
    r = await api("POST", `/api/v1/dev/payments/${intent3.paymentId}/simulate`, { token: customerSession.token });
    assert(r.json.data?.outcome === "late_refunding", `simulate3 late: ${JSON.stringify(r.json)}`);

    const exceptions = await db
      .select()
      .from(paymentExceptions)
      .where(eq(paymentExceptions.orderId, order3.id));
    assert(exceptions.some((e) => e.type === "late_payment"), "late_payment exception recorded");
    const refunds3 = await db
      .select()
      .from(refundTransactions)
      .where(eq(refundTransactions.orderId, order3.id));
    assert(refunds3.some((x) => x.status === "succeeded"), "late payment auto refund succeeded");
    console.log("flow3 OK: late payment -> exception + auto refund");

    console.log("ALL PAYMENT FLOWS PASSED");
  } finally {
    if (createdOrderIds.length > 0) {
      await db.delete(paymentExceptions).where(inArray(paymentExceptions.orderId, createdOrderIds));
      await db.delete(refundTransactions).where(inArray(refundTransactions.orderId, createdOrderIds));
      await db.delete(paymentTransactions).where(inArray(paymentTransactions.orderId, createdOrderIds));
      await db.delete(inventoryReservations).where(inArray(inventoryReservations.orderId, createdOrderIds));
      await db.delete(orderStatusEvents).where(inArray(orderStatusEvents.orderId, createdOrderIds));
      await db.delete(orderItems).where(inArray(orderItems.orderId, createdOrderIds));
      await db.delete(orders).where(inArray(orders.id, createdOrderIds));
    }
    await db.delete(productSkus).where(eq(productSkus.id, ids.sku));
    await db.delete(products).where(eq(products.id, ids.product));
    await db.delete(merchantStaff).where(eq(merchantStaff.merchantId, ids.merchant));
    await db.delete(merchants).where(eq(merchants.id, ids.merchant));
    await db.delete(userAddresses).where(eq(userAddresses.id, ids.address));
    await db.delete(userSessions).where(inArray(userSessions.userId, [ids.customer, ids.merchantOwner]));
    await db.delete(userRoles).where(inArray(userRoles.userId, [ids.customer, ids.merchantOwner]));
    await db.delete(users).where(inArray(users.id, [ids.customer, ids.merchantOwner]));
    await closeDb();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});

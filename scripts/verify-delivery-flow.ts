/**
 * 开发环境配送闭环验证脚本（模拟支付适配器）。
 * 平台配送：下单→支付→商家接单→出餐(生成任务)→骑手接单→取餐→开始→送达→订单完成。
 * 商家自配送：下单→支付→接单→出餐(自配送任务)→开始自配送→确认送达→订单完成。
 * 结束后清理全部临时数据。不用于生产。
 *
 * 运行：pnpm exec tsx scripts/verify-delivery-flow.ts  （需 pnpm dev 已启动）
 */
import { createHash, randomBytes, randomUUID } from "node:crypto";

import { eq, inArray } from "drizzle-orm";

import { closeDb, getDb } from "../lib/db/client";
import {
  courierProfiles,
  deliveryEvents,
  deliveryTasks,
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

interface Envelope {
  data?: {
    order?: { id: string; status: string; deliveryProvider: string };
    intent?: { mode: string; paymentId: string };
    outcome?: string;
    task?: { id: string; status: string; room?: string | null } | null;
    tasks?: { id: string; status: string }[];
    courier?: { id: string; status: string };
  };
}

function newSession(): { token: string; hash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: createHash("sha256").update(token).digest("hex") };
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

async function createOrderAndPay(
  customerToken: string,
  checkout: Record<string, unknown>,
): Promise<string> {
  let r = await api("POST", "/api/v1/orders", {
    token: customerToken,
    body: checkout,
    headers: { "idempotency-key": `vd-${randomUUID()}` },
  });
  assert(r.json.data?.order, `create order: ${r.status}`);
  const orderId = r.json.data.order.id;

  r = await api("POST", `/api/v1/orders/${orderId}/payment-intents`, {
    token: customerToken,
  });
  assert(r.json.data?.intent, `intent: ${r.status}`);
  r = await api("POST", `/api/v1/dev/payments/${r.json.data.intent.paymentId}/simulate`, {
    token: customerToken,
  });
  assert(r.json.data?.outcome === "advanced", `simulate: ${JSON.stringify(r.json)}`);
  return orderId;
}

async function main(): Promise<void> {
  const db = getDb();
  const keyring = loadPiiKeyring();
  const enc = encryptSecret("13800138000", keyring);
  const ids = {
    customer: randomUUID(),
    merchantOwner: randomUUID(),
    selfOwner: randomUUID(),
    courier: randomUUID(),
    merchant: randomUUID(),
    selfMerchant: randomUUID(),
    product: randomUUID(),
    sku: randomUUID(),
    selfProduct: randomUUID(),
    selfSku: randomUUID(),
    address: randomUUID(),
    courierProfile: randomUUID(),
  };
  const customer = newSession();
  const merchantS = newSession();
  const selfS = newSession();
  const courierS = newSession();
  const orderIds: string[] = [];

  try {
    const zone = await db.select({ id: dormZones.id }).from(dormZones).where(eq(dormZones.status, "active")).limit(1);
    const building = await db.select({ id: dormBuildings.id }).from(dormBuildings).where(eq(dormBuildings.name, "4栋")).limit(1);
    assert(zone[0] && building[0], "need active zone + 4栋 (run pnpm seed:area)");

    await db.insert(users).values([
      { id: ids.customer, displayName: "配送验证顾客" },
      { id: ids.merchantOwner, displayName: "配送验证店主" },
      { id: ids.selfOwner, displayName: "自配送验证店主" },
      { id: ids.courier, displayName: "配送验证骑手" },
    ]);
    await db.insert(userRoles).values([
      { userId: ids.customer, role: "customer", status: "active", approvedAt: new Date() },
      { userId: ids.merchantOwner, role: "merchant", status: "active", approvedAt: new Date() },
      { userId: ids.selfOwner, role: "merchant", status: "active", approvedAt: new Date() },
      { userId: ids.courier, role: "courier", status: "active", approvedAt: new Date() },
    ]);
    await db.insert(userSessions).values([
      { userId: ids.customer, tokenHash: customer.hash, activeRole: "customer", client: "mini_program", expiresAt: new Date(Date.now() + 3600_000) },
      { userId: ids.merchantOwner, tokenHash: merchantS.hash, activeRole: "merchant", client: "mini_program", expiresAt: new Date(Date.now() + 3600_000) },
      { userId: ids.selfOwner, tokenHash: selfS.hash, activeRole: "merchant", client: "mini_program", expiresAt: new Date(Date.now() + 3600_000) },
      { userId: ids.courier, tokenHash: courierS.hash, activeRole: "courier", client: "mini_program", expiresAt: new Date(Date.now() + 3600_000) },
    ]);
    await db.insert(userAddresses).values({
      id: ids.address, userId: ids.customer, buildingId: building[0].id, floor: 7, room: "714",
      contactName: "配送验证顾客", phoneCiphertext: enc.ciphertext, phoneIv: enc.iv,
      piiKeyVersion: enc.keyVersion, phoneLast4: "8000", isDefault: true, status: "active",
    });
    await db.insert(courierProfiles).values({
      id: ids.courierProfile, userId: ids.courier, zoneId: zone[0].id,
      status: "approved", availabilityStatus: "online",
    });

    // platform merchant
    await db.insert(merchants).values({
      id: ids.merchant, zoneId: zone[0].id, name: `配送验证平台店-${ids.merchant.slice(0, 5)}`,
      status: "active", acceptingOrders: true, prepMinutes: 10, minOrderCents: 0, packFeeCents: 0,
      supportsPlatformDelivery: true, supportsSelfDelivery: false,
      contactPhoneCiphertext: enc.ciphertext, contactPhoneIv: enc.iv, piiKeyVersion: enc.keyVersion, contactPhoneLast4: "8000",
    });
    await db.insert(merchantStaff).values({ merchantId: ids.merchant, userId: ids.merchantOwner, role: "owner", status: "active" });
    await db.insert(products).values({ id: ids.product, merchantId: ids.merchant, name: "平台验证餐", status: "active" });
    await db.insert(productSkus).values({ id: ids.sku, productId: ids.product, name: "默认", priceCents: 1200, stockQuantity: 50, unlimitedStock: false, status: "active" });

    // self-delivery merchant
    await db.insert(merchants).values({
      id: ids.selfMerchant, zoneId: zone[0].id, name: `配送验证自送店-${ids.selfMerchant.slice(0, 5)}`,
      status: "active", acceptingOrders: true, prepMinutes: 10, minOrderCents: 0, packFeeCents: 0,
      supportsPlatformDelivery: false, supportsSelfDelivery: true,
      contactPhoneCiphertext: enc.ciphertext, contactPhoneIv: enc.iv, piiKeyVersion: enc.keyVersion, contactPhoneLast4: "8000",
    });
    await db.insert(merchantStaff).values({ merchantId: ids.selfMerchant, userId: ids.selfOwner, role: "owner", status: "active" });
    await db.insert(products).values({ id: ids.selfProduct, merchantId: ids.selfMerchant, name: "自送验证餐", status: "active" });
    await db.insert(productSkus).values({ id: ids.selfSku, productId: ids.selfProduct, name: "默认", priceCents: 1000, stockQuantity: 50, unlimitedStock: false, status: "active" });

    // ---- platform delivery flow ----
    const checkout = { merchantId: ids.merchant, addressId: ids.address, deliveryMethod: "downstairs", items: [{ skuId: ids.sku, quantity: 1 }] };
    const orderId = await createOrderAndPay(customer.token, checkout);
    orderIds.push(orderId);

    let r = await api("POST", `/api/v1/merchant/orders/${orderId}/accept`, { token: merchantS.token });
    assert(r.json.data?.order?.status === "preparing", `merchant accept: ${JSON.stringify(r.json)}`);
    r = await api("POST", `/api/v1/merchant/orders/${orderId}/ready`, { token: merchantS.token });
    assert(r.status === 200, `merchant ready: ${r.status} ${JSON.stringify(r.json)}`);
    const readyTask = r.json.data?.task;
    assert(readyTask && readyTask.status === "available", "platform task available after ready");
    const taskId = readyTask.id;

    r = await api("GET", "/api/v1/delivery/tasks/available", { token: courierS.token });
    assert((r.json.data?.tasks ?? []).some((t) => t.id === taskId), "courier sees task in pool");

    r = await api("POST", `/api/v1/delivery/tasks/${taskId}/accept`, { token: courierS.token });
    assert(r.json.data?.task?.status === "accepted", `courier accept: ${JSON.stringify(r.json)}`);
    // room revealed after accept
    assert(typeof r.json.data?.task?.room === "string", "room revealed after accept");

    r = await api("POST", `/api/v1/delivery/tasks/${taskId}/pickup`, { token: courierS.token });
    assert(r.json.data?.task?.status === "picked_up", `pickup: ${JSON.stringify(r.json)}`);
    r = await api("GET", `/api/v1/orders/${orderId}`, { token: customer.token });
    assert(r.json.data?.order?.status === "delivering", "order delivering after pickup");

    r = await api("POST", `/api/v1/delivery/tasks/${taskId}/start`, { token: courierS.token });
    assert(r.json.data?.task?.status === "delivering", `start: ${JSON.stringify(r.json)}`);
    r = await api("POST", `/api/v1/delivery/tasks/${taskId}/complete`, { token: courierS.token });
    assert(r.json.data?.task?.status === "completed", `complete: ${JSON.stringify(r.json)}`);
    r = await api("GET", `/api/v1/orders/${orderId}`, { token: customer.token });
    assert(r.json.data?.order?.status === "completed", "order completed after delivery");
    console.log("platform delivery flow OK");

    // ---- merchant self-delivery flow ----
    const selfCheckout = { merchantId: ids.selfMerchant, addressId: ids.address, deliveryMethod: "downstairs", items: [{ skuId: ids.selfSku, quantity: 1 }] };
    const selfOrderId = await createOrderAndPay(customer.token, selfCheckout);
    orderIds.push(selfOrderId);

    r = await api("POST", `/api/v1/merchant/orders/${selfOrderId}/accept`, { token: selfS.token });
    assert(r.json.data?.order?.status === "preparing", `self accept: ${JSON.stringify(r.json)}`);
    r = await api("POST", `/api/v1/merchant/orders/${selfOrderId}/ready`, { token: selfS.token });
    const selfTask = r.json.data?.task;
    assert(selfTask && selfTask.status === "accepted", "self task accepted after ready");
    const selfTaskId = selfTask.id;

    r = await api("POST", `/api/v1/merchant/orders/${selfOrderId}/self-delivery`, { token: selfS.token });
    assert(r.status === 200, `self start: ${r.status} ${JSON.stringify(r.json)}`);
    r = await api("GET", `/api/v1/orders/${selfOrderId}`, { token: customer.token });
    assert(r.json.data?.order?.status === "delivering", "self order delivering");

    r = await api("POST", `/api/v1/merchant/orders/${selfOrderId}/complete-delivery`, { token: selfS.token });
    assert(r.status === 200, `self complete: ${r.status} ${JSON.stringify(r.json)}`);
    r = await api("GET", `/api/v1/orders/${selfOrderId}`, { token: customer.token });
    assert(r.json.data?.order?.status === "completed", "self order completed");
    console.log("merchant self-delivery flow OK");

    // events recorded
    const events = await db.select().from(deliveryEvents).where(eq(deliveryEvents.taskId, taskId));
    assert(events.length >= 4, "delivery events recorded");
    console.log("delivery events:", events.length);

    console.log("ALL DELIVERY FLOWS PASSED");
  } finally {
    for (const oid of orderIds) {
      await db.delete(paymentExceptions).where(eq(paymentExceptions.orderId, oid));
      await db.delete(refundTransactions).where(eq(refundTransactions.orderId, oid));
      await db.delete(paymentTransactions).where(eq(paymentTransactions.orderId, oid));
      await db.delete(inventoryReservations).where(eq(inventoryReservations.orderId, oid));
    }
    const taskIds = (await db.select({ id: deliveryTasks.id }).from(deliveryTasks).where(inArray(deliveryTasks.orderId, orderIds))).map((t) => t.id);
    if (taskIds.length) {
      await db.delete(deliveryEvents).where(inArray(deliveryEvents.taskId, taskIds));
      await db.delete(deliveryTasks).where(inArray(deliveryTasks.id, taskIds));
    }
    if (orderIds.length) {
      await db.delete(orderStatusEvents).where(inArray(orderStatusEvents.orderId, orderIds));
      await db.delete(orderItems).where(inArray(orderItems.orderId, orderIds));
      await db.delete(orders).where(inArray(orders.id, orderIds));
    }
    await db.delete(courierProfiles).where(eq(courierProfiles.id, ids.courierProfile));
    await db.delete(productSkus).where(inArray(productSkus.id, [ids.sku, ids.selfSku]));
    await db.delete(products).where(inArray(products.id, [ids.product, ids.selfProduct]));
    await db.delete(merchantStaff).where(inArray(merchantStaff.merchantId, [ids.merchant, ids.selfMerchant]));
    await db.delete(merchants).where(inArray(merchants.id, [ids.merchant, ids.selfMerchant]));
    await db.delete(userAddresses).where(eq(userAddresses.id, ids.address));
    await db.delete(userSessions).where(inArray(userSessions.userId, [ids.customer, ids.merchantOwner, ids.selfOwner, ids.courier]));
    await db.delete(userRoles).where(inArray(userRoles.userId, [ids.customer, ids.merchantOwner, ids.selfOwner, ids.courier]));
    await db.delete(users).where(inArray(users.id, [ids.customer, ids.merchantOwner, ids.selfOwner, ids.courier]));
    await closeDb();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});

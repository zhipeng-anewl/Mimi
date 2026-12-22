import { and, eq } from "drizzle-orm";

import { closeDb, getDb } from "../lib/db/client";
import {
  dormZones,
  merchantStaff,
  merchants,
  productSkus,
  products,
  userRoles,
  users,
} from "../lib/db/schema";
import {
  encryptSecret,
  loadPiiKeyring,
} from "../lib/modules/privacy/secret-box";

const DEMO_MERCHANT_NAME = "示例档口";

interface DemoProduct {
  readonly name: string;
  readonly description: string;
  readonly skus: readonly {
    readonly name: string;
    readonly priceCents: number;
    readonly stockQuantity: number;
    readonly unlimitedStock: boolean;
  }[];
}

const DEMO_PRODUCTS: readonly DemoProduct[] = [
  {
    name: "黄焖鸡米饭",
    description: "示例商品，鸡肉、香菇和青椒，配米饭。",
    skus: [
      {
        name: "小份",
        priceCents: 1500,
        stockQuantity: 50,
        unlimitedStock: false,
      },
      {
        name: "大份",
        priceCents: 1800,
        stockQuantity: 40,
        unlimitedStock: false,
      },
    ],
  },
  {
    name: "香辣鸡腿饭",
    description: "示例商品，香辣鸡腿配时蔬和米饭。",
    skus: [
      {
        name: "默认",
        priceCents: 1600,
        stockQuantity: 30,
        unlimitedStock: false,
      },
    ],
  },
  {
    name: "西红柿鸡蛋盖饭",
    description: "示例商品，酸甜家常口味。",
    skus: [
      {
        name: "默认",
        priceCents: 1400,
        stockQuantity: 25,
        unlimitedStock: false,
      },
    ],
  },
  {
    name: "冰可乐",
    description: "示例饮品。",
    skus: [
      {
        name: "听装",
        priceCents: 300,
        stockQuantity: 100,
        unlimitedStock: false,
      },
    ],
  },
  {
    name: "酸梅汤",
    description: "示例饮品，库存不限量。",
    skus: [
      {
        name: "杯装",
        priceCents: 400,
        stockQuantity: 0,
        unlimitedStock: true,
      },
    ],
  },
];

async function findOrCreateDemoOwnerUserId(): Promise<string> {
  const configured = process.env.DEMO_OWNER_USER_ID?.trim();

  if (configured !== undefined && configured.length > 0) {
    return configured;
  }

  const existing = await getDb()
    .select({ id: users.id })
    .from(users)
    .where(eq(users.displayName, "演示店主"))
    .limit(1);

  if (existing[0] !== undefined) {
    return existing[0].id;
  }

  const inserted = await getDb()
    .insert(users)
    .values({ displayName: "演示店主" })
    .returning({ id: users.id });
  const userId = inserted[0]?.id;

  if (userId === undefined) {
    throw new Error("演示店主创建失败");
  }

  return userId;
}

async function main(): Promise<void> {
  const db = getDb();
  const ownerUserId = await findOrCreateDemoOwnerUserId();
  const zoneRows = await db
    .select({ id: dormZones.id, name: dormZones.name })
    .from(dormZones)
    .where(eq(dormZones.status, "active"))
    .limit(1);
  const zone = zoneRows[0];

  if (zone === undefined) {
    throw new Error("没有生效中的宿舍区，请先执行 pnpm seed:area");
  }

  const keyring = loadPiiKeyring();
  const demoPhone = "13800138000";
  const encryptedPhone = encryptSecret(demoPhone, keyring);
  const contactPhoneLast4 = demoPhone.slice(-4);

  const result = await db.transaction(async (tx) => {
    const existingMerchant = await tx
      .select()
      .from(merchants)
      .where(
        and(
          eq(merchants.zoneId, zone.id),
          eq(merchants.name, DEMO_MERCHANT_NAME),
        ),
      )
      .limit(1);

    let merchantId = existingMerchant[0]?.id;

    if (merchantId === undefined) {
      const inserted = await tx
        .insert(merchants)
        .values({
          zoneId: zone.id,
          name: DEMO_MERCHANT_NAME,
          description: "演示店铺：黄焖鸡、盖饭和饮品。",
          status: "active",
          acceptingOrders: true,
          prepMinutes: 15,
          minOrderCents: 1000,
          packFeeCents: 100,
          supportsSelfDelivery: true,
          supportsPlatformDelivery: true,
          contactPhoneCiphertext: encryptedPhone.ciphertext,
          contactPhoneIv: encryptedPhone.iv,
          piiKeyVersion: encryptedPhone.keyVersion,
          contactPhoneLast4,
        })
        .returning({ id: merchants.id });

      merchantId = inserted[0]?.id;
    } else {
      await tx
        .update(merchants)
        .set({
          status: "active",
          acceptingOrders: true,
          updatedAt: new Date(),
        })
        .where(eq(merchants.id, merchantId));
    }

    if (merchantId === undefined) {
      throw new Error("演示商家创建失败");
    }

    // 演示店铺使用独立演示店主，不占用真实登录账号的商家身份。
    await tx
      .delete(merchantStaff)
      .where(eq(merchantStaff.merchantId, merchantId));

    await tx.insert(merchantStaff).values({
      merchantId,
      userId: ownerUserId,
      role: "owner",
      status: "active",
    });

    await tx
      .insert(userRoles)
      .values({
        userId: ownerUserId,
        role: "merchant",
        status: "active",
        approvedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [userRoles.userId, userRoles.role],
        set: { status: "active", approvedAt: new Date() },
      });

    for (const [productIndex, productDefinition] of DEMO_PRODUCTS.entries()) {
      const existingProduct = await tx
        .select()
        .from(products)
        .where(
          and(
            eq(products.merchantId, merchantId),
            eq(products.name, productDefinition.name),
          ),
        )
        .limit(1);

      let productId = existingProduct[0]?.id;

      if (productId === undefined) {
        const inserted = await tx
          .insert(products)
          .values({
            merchantId,
            name: productDefinition.name,
            description: productDefinition.description,
            status: "active",
            displayOrder: productIndex,
          })
          .returning({ id: products.id });
        productId = inserted[0]?.id;
      } else {
        await tx
          .update(products)
          .set({
            status: "active",
            displayOrder: productIndex,
            updatedAt: new Date(),
          })
          .where(eq(products.id, productId));
      }

      if (productId === undefined) {
        throw new Error(`商品 ${productDefinition.name} 创建失败`);
      }

      for (const skuDefinition of productDefinition.skus) {
        const existingSku = await tx
          .select({ id: productSkus.id })
          .from(productSkus)
          .where(
            and(
              eq(productSkus.productId, productId),
              eq(productSkus.name, skuDefinition.name),
            ),
          )
          .limit(1);

        if (existingSku[0] === undefined) {
          await tx.insert(productSkus).values({
            productId,
            name: skuDefinition.name,
            priceCents: skuDefinition.priceCents,
            stockQuantity: skuDefinition.stockQuantity,
            unlimitedStock: skuDefinition.unlimitedStock,
            status: "active",
          });
        }
      }
    }

    return merchantId;
  });

  console.log("演示商家已就绪：");
  console.log(
    JSON.stringify(
      {
        merchantId: result,
        merchantName: DEMO_MERCHANT_NAME,
        zone: zone.name,
        ownerUserId: `${ownerUserId.slice(0, 8)}...`,
        products: DEMO_PRODUCTS.length,
      },
      null,
      2,
    ),
  );
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });

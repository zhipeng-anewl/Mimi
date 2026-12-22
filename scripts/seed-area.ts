import { and, eq } from "drizzle-orm";

import { closeDb, getDb } from "../lib/db/client";
import {
  agreementVersions,
  campuses,
  dormBuildings,
  dormZones,
} from "../lib/db/schema";
import {
  CAMPUS_NAME,
  DORM_BUILDINGS,
  DORM_ZONE_NAME,
} from "../lib/modules/areas/catalog";

const AGREEMENT_VERSION = "2026-11-17";

async function main(): Promise<void> {
  const db = getDb();
  const now = new Date();

  await db.transaction(async (tx) => {
    const existingCampus = await tx
      .select()
      .from(campuses)
      .where(eq(campuses.name, CAMPUS_NAME))
      .limit(1);

    let campusId = existingCampus[0]?.id;

    if (campusId === undefined) {
      const inserted = await tx
        .insert(campuses)
        .values({
          name: CAMPUS_NAME,
          status: "active",
          timezone: "Asia/Shanghai",
        })
        .returning({ id: campuses.id });
      campusId = inserted[0]?.id;
    } else {
      await tx
        .update(campuses)
        .set({ status: "active", updatedAt: now })
        .where(eq(campuses.id, campusId));
    }

    if (campusId === undefined) {
      throw new Error("校区创建失败");
    }

    const existingZone = await tx
      .select()
      .from(dormZones)
      .where(
        and(
          eq(dormZones.campusId, campusId),
          eq(dormZones.name, DORM_ZONE_NAME),
        ),
      )
      .limit(1);

    let zoneId = existingZone[0]?.id;

    if (zoneId === undefined) {
      const inserted = await tx
        .insert(dormZones)
        .values({
          campusId,
          name: DORM_ZONE_NAME,
          status: "active",
        })
        .returning({ id: dormZones.id });
      zoneId = inserted[0]?.id;
    } else {
      await tx
        .update(dormZones)
        .set({ status: "active", updatedAt: now })
        .where(eq(dormZones.id, zoneId));
    }

    if (zoneId === undefined) {
      throw new Error("宿舍区创建失败");
    }

    for (const building of DORM_BUILDINGS) {
      const existingBuilding = await tx
        .select()
        .from(dormBuildings)
        .where(
          and(
            eq(dormBuildings.zoneId, zoneId),
            eq(dormBuildings.name, building.name),
          ),
        )
        .limit(1);

      if (existingBuilding[0] === undefined) {
        await tx.insert(dormBuildings).values({
          zoneId,
          name: building.name,
          sortOrder: building.number,
          floorCount: building.floorCount,
          downstairsEnabled: true,
          doorEnabled: false,
          status: "active",
        });
      } else {
        await tx
          .update(dormBuildings)
          .set({
            sortOrder: building.number,
            floorCount: building.floorCount,
            status: "active",
            updatedAt: now,
          })
          .where(eq(dormBuildings.id, existingBuilding[0].id));
      }
    }

    await tx
      .insert(agreementVersions)
      .values([
        {
          agreementType: "user",
          version: AGREEMENT_VERSION,
          contentUrl: "/legal/user-agreement",
          status: "published",
          publishedAt: now,
          createdBy: null,
        },
        {
          agreementType: "privacy",
          version: AGREEMENT_VERSION,
          contentUrl: "/legal/privacy-policy",
          status: "published",
          publishedAt: now,
          createdBy: null,
        },
      ])
      .onConflictDoNothing();
  });

  console.log(
    `区域初始化完成：${CAMPUS_NAME} / ${DORM_ZONE_NAME} / ${DORM_BUILDINGS.length} 栋`,
  );
  console.log(`用户协议版本：${AGREEMENT_VERSION}`);
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });

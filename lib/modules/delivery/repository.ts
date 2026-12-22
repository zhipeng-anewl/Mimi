import {
  and,
  asc,
  desc,
  eq,
  gt,
  inArray,
  lt,
  max,
  sql,
  type SQL,
} from "drizzle-orm";

import { getDb } from "@/lib/db/client";
import {
  courierProfiles,
  deliveryEvents,
  deliveryIssueReports,
  deliveryTasks,
  dormBuildings,
  orders,
  userRoles,
  users,
  type CourierAvailabilityStatus,
  type CourierStatus,
  type DeliveryAssigneeType,
  type DeliveryMethod,
  type DeliveryProvider,
  type DeliveryTaskStatus,
} from "@/lib/db/schema";
import {
  writeAuditLogWithTx,
  type AuditLogInput,
} from "@/lib/modules/audit/audit-log";

import { courierRoleSyncFor } from "./courier-role";

import type {
  CourierProfileRecord,
  DeliveryRepository,
  DeliveryTaskRecord,
} from "./types";

type CourierRow = typeof courierProfiles.$inferSelect;
type TaskRow = typeof deliveryTasks.$inferSelect;

function mapCourier(row: CourierRow): CourierProfileRecord {
  return {
    id: row.id,
    userId: row.userId,
    zoneId: row.zoneId,
    status: row.status as CourierStatus,
    availabilityStatus: row.availabilityStatus as CourierAvailabilityStatus,
    activeTaskLimit: row.activeTaskLimit,
    realName: row.realName,
    phone: row.phone,
    studentNo: row.studentNo,
    school: row.school,
    college: row.college,
    major: row.major,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function mapTask(
  row: TaskRow,
  orderNo: string,
  buildingName: string,
): DeliveryTaskRecord {
  return {
    id: row.id,
    orderId: row.orderId,
    orderNo,
    attemptNo: row.attemptNo,
    provider: row.provider as DeliveryProvider,
    status: row.status as DeliveryTaskStatus,
    assigneeType: row.assigneeType as DeliveryAssigneeType,
    courierId: row.courierId,
    merchantId: row.merchantId,
    buildingId: row.buildingId,
    buildingName,
    deliveryMethod: row.deliveryMethod as DeliveryMethod,
    deliveryFeeCents: row.deliveryFeeCents,
    courierFeeCents: row.courierFeeCents,
    availableAt: row.availableAt,
    availableExpiresAt: row.availableExpiresAt,
    acceptedAt: row.acceptedAt,
    pickedUpAt: row.pickedUpAt,
    deliveredAt: row.deliveredAt,
    version: row.version,
    createdAt: row.createdAt,
  };
}

const ACTIVE_TASK_STATUSES: DeliveryTaskStatus[] = [
  "available",
  "accepted",
  "picked_up",
  "delivering",
  "issue_pending",
];

type TaskJoinRow = {
  task: TaskRow;
  orderNo: string;
  buildingName: string;
};

async function loadTasks(rows: TaskJoinRow[]): Promise<DeliveryTaskRecord[]> {
  return rows.map((row) => mapTask(row.task, row.orderNo, row.buildingName));
}

async function selectTasksWithJoins(
  where: SQL<unknown> | undefined,
  options?: {
    order?: "available" | "created_desc";
    limit?: number;
  },
): Promise<TaskJoinRow[]> {
  const base = getDb()
    .select({
      task: deliveryTasks,
      orderNo: orders.orderNo,
      buildingName: dormBuildings.name,
    })
    .from(deliveryTasks)
    .innerJoin(orders, eq(deliveryTasks.orderId, orders.id))
    .innerJoin(dormBuildings, eq(deliveryTasks.buildingId, dormBuildings.id))
    .where(where)
    .$dynamic();

  if (options?.order === "available") {
    base.orderBy(asc(deliveryTasks.availableAt), asc(deliveryTasks.createdAt));
  } else if (options?.order === "created_desc") {
    base.orderBy(desc(deliveryTasks.createdAt));
  }

  if (options?.limit !== undefined) {
    base.limit(options.limit);
  }

  return await base;
}

export function createDrizzleDeliveryRepository(): DeliveryRepository {
  const repository: DeliveryRepository = {
    async findCourierByUserId(userId) {
      const rows = await getDb()
        .select()
        .from(courierProfiles)
        .where(eq(courierProfiles.userId, userId))
        .limit(1);
      const row = rows[0];
      return row === undefined ? null : mapCourier(row);
    },

    async listCouriers() {
      const rows = await getDb()
        .select({
          courier: courierProfiles,
          displayName: users.displayName,
        })
        .from(courierProfiles)
        .innerJoin(users, eq(courierProfiles.userId, users.id))
        .orderBy(desc(courierProfiles.createdAt));

      return rows.map((row) => ({
        courier: mapCourier(row.courier),
        displayName: row.displayName,
      }));
    },

    async findCourierById(courierId) {
      const rows = await getDb()
        .select()
        .from(courierProfiles)
        .where(eq(courierProfiles.id, courierId))
        .limit(1);
      const row = rows[0];
      return row === undefined ? null : mapCourier(row);
    },

    async createCourier(input) {
      const rows = await getDb()
        .insert(courierProfiles)
        .values({
          userId: input.userId,
          zoneId: input.zoneId,
          status: "pending",
          availabilityStatus: "offline",
          realName: input.realName,
          phone: input.phone,
          studentNo: input.studentNo,
          school: input.school,
          college: input.college,
          major: input.major,
        })
        .onConflictDoNothing({ target: courierProfiles.userId })
        .returning();
      const row = rows[0];

      // 并发重复申请：唯一约束吸收冲突，由应用服务返回既有档案或 409。
      return row === undefined ? null : mapCourier(row);
    },

    async setCourierStatus(courierId, status, approvedBy, audit) {
      const now = new Date();
      const roleSync = courierRoleSyncFor(status);

      await getDb().transaction(async (tx) => {
        const rows = await tx
          .update(courierProfiles)
          .set({
            status,
            approvedBy,
            approvedAt: status === "approved" ? now : null,
            availabilityStatus: "offline",
            updatedAt: now,
          })
          .where(eq(courierProfiles.id, courierId))
          .returning({ userId: courierProfiles.userId });
        const courier = rows[0];

        // 审核通过授予 courier 角色，暂停时同步停权，避免 user_roles 与档案不一致。
        if (courier !== undefined && roleSync !== null) {
          if (roleSync.status === "active") {
            await tx
              .insert(userRoles)
              .values({
                userId: courier.userId,
                role: "courier",
                status: "active",
                approvedAt: now,
              })
              .onConflictDoUpdate({
                target: [userRoles.userId, userRoles.role],
                set: { status: "active", approvedAt: now },
              });
          } else {
            await tx
              .update(userRoles)
              .set({ status: roleSync.status })
              .where(
                and(
                  eq(userRoles.userId, courier.userId),
                  eq(userRoles.role, "courier"),
                ),
              );
          }
        }

        if (audit !== undefined) {
          await writeAuditLogWithTx(tx, audit);
        }
      });
    },

    async setCourierAvailability(courierId, availability, at) {
      await getDb()
        .update(courierProfiles)
        .set({
          availabilityStatus: availability,
          lastOnlineAt: availability === "online" ? at : undefined,
          updatedAt: at,
        })
        .where(eq(courierProfiles.id, courierId));
    },

    async findActiveTaskByOrder(orderId) {
      const rows = await selectTasksWithJoins(
        and(
          eq(deliveryTasks.orderId, orderId),
          inArray(deliveryTasks.status, ACTIVE_TASK_STATUSES),
        ),
        { order: "created_desc", limit: 1 },
      );
      const result = await loadTasks(rows);
      return result[0] ?? null;
    },

    async findTaskById(taskId) {
      const rows = await selectTasksWithJoins(eq(deliveryTasks.id, taskId), {
        limit: 1,
      });
      const result = await loadTasks(rows);
      return result[0] ?? null;
    },

    async nextAttemptNo(orderId) {
      const rows = await getDb()
        .select({ value: max(deliveryTasks.attemptNo) })
        .from(deliveryTasks)
        .where(eq(deliveryTasks.orderId, orderId));
      return Number(rows[0]?.value ?? 0) + 1;
    },

    async createTask(input) {
      const isPlatform = input.provider === "platform";
      const now = new Date();
      let taskId: string | null = null;

      await getDb().transaction(async (tx) => {
        const rows = await tx
          .insert(deliveryTasks)
          .values({
            orderId: input.orderId,
            attemptNo: input.attemptNo,
            provider: input.provider,
            status: isPlatform ? "available" : "accepted",
            assigneeType: input.assigneeType,
            merchantId: input.merchantId,
            pickupPointId: input.pickupPointId,
            buildingId: input.buildingId,
            deliveryMethod: input.deliveryMethod,
            deliveryFeeCents: input.deliveryFeeCents,
            availableAt: isPlatform ? now : null,
            availableExpiresAt: isPlatform
              ? new Date(now.getTime() + input.availableMinutes * 60 * 1000)
              : null,
            acceptedAt: isPlatform ? null : now,
          })
          .returning();
        const row = rows[0];

        if (row === undefined) {
          throw new Error("配送任务创建失败");
        }

        taskId = row.id;

        await tx.insert(deliveryEvents).values({
          taskId: row.id,
          fromStatus: null,
          toStatus: row.status as DeliveryTaskStatus,
          actorType: "system",
          reasonCode: "task_created",
        });
      });

      if (taskId === null) {
        throw new Error("配送任务创建失败");
      }

      const loaded = await repository.findTaskById(taskId);

      if (loaded === null) {
        throw new Error("配送任务创建后读取失败");
      }

      return loaded;
    },

    async listAvailableTasks(input) {
      const rows = await selectTasksWithJoins(
        and(
          eq(deliveryTasks.status, "available"),
          eq(deliveryTasks.provider, "platform"),
          gt(deliveryTasks.availableExpiresAt, input.now),
          eq(dormBuildings.zoneId, input.zoneId),
        ),
        { order: "available", limit: input.limit },
      );

      return loadTasks(rows);
    },

    async countActiveTasks(courierId) {
      const rows = await getDb()
        .select({ value: sql<number>`count(*)` })
        .from(deliveryTasks)
        .where(
          and(
            eq(deliveryTasks.courierId, courierId),
            inArray(deliveryTasks.status, [
              "accepted",
              "picked_up",
              "delivering",
              "issue_pending",
            ]),
          ),
        );
      return Number(rows[0]?.value ?? 0);
    },

    async listCourierTasks(courierId, active) {
      const rows = await selectTasksWithJoins(
        and(
          eq(deliveryTasks.courierId, courierId),
          active
            ? inArray(deliveryTasks.status, ACTIVE_TASK_STATUSES)
            : inArray(deliveryTasks.status, [
                "completed",
                "cancelled",
                "expired",
              ]),
        ),
        { order: "created_desc", limit: 50 },
      );
      return loadTasks(rows);
    },

    async transitionTask(input) {
      const setValues: Record<string, unknown> = {
        status: input.nextStatus,
        version: sql`${deliveryTasks.version} + 1`,
        updatedAt: new Date(),
      };

      for (const [key, value] of Object.entries(input.set)) {
        if (value !== undefined) {
          setValues[key] = value;
        }
      }

      return getDb().transaction(async (tx) => {
        const rows = await tx
          .update(deliveryTasks)
          .set(setValues)
          .where(
            and(
              eq(deliveryTasks.id, input.taskId),
              eq(deliveryTasks.status, input.expectedStatus),
              eq(deliveryTasks.version, input.expectedVersion),
            ),
          )
          .returning({ id: deliveryTasks.id });

        if (rows.length === 0) {
          return false;
        }

        await tx.insert(deliveryEvents).values({
          taskId: input.taskId,
          fromStatus: input.expectedStatus,
          toStatus: input.nextStatus,
          actorType: input.event.actorType,
          actorId: input.event.actorId,
          reasonCode: input.event.reasonCode,
          reasonText: input.event.reasonText,
        });

        if (input.issue !== undefined) {
          await tx.insert(deliveryIssueReports).values({
            taskId: input.taskId,
            reporterType: input.issue.reporterType,
            reporterId: input.issue.reporterId,
            type: input.issue.type,
            description: input.issue.description,
            status: "open",
          });
        }

        return true;
      });
    },

    async reassignTask(input) {
      const db = getDb();
      let newTaskId: string | null = null;

      const applied = await db.transaction(async (tx) => {
        const now = new Date();
        const cancelled = await tx
          .update(deliveryTasks)
          .set({
            status: "cancelled",
            cancelledAt: now,
            cancelReasonCode: "reassign",
            cancelledByType: "admin",
            version: sql`${deliveryTasks.version} + 1`,
            updatedAt: now,
          })
          .where(
            and(
              eq(deliveryTasks.id, input.currentTaskId),
              eq(deliveryTasks.status, input.expectedStatus),
              eq(deliveryTasks.version, input.expectedVersion),
            ),
          )
          .returning();
        const current = cancelled[0];

        if (current === undefined) {
          return false;
        }

        await tx.insert(deliveryEvents).values({
          taskId: input.currentTaskId,
          fromStatus: input.expectedStatus,
          toStatus: "cancelled",
          actorType: "admin",
          actorId: input.actorId,
          reasonCode: "reassign",
          reasonText: input.reason,
        });

        const maxRows = await tx
          .select({ value: max(deliveryTasks.attemptNo) })
          .from(deliveryTasks)
          .where(eq(deliveryTasks.orderId, current.orderId));
        const attemptNo = Number(maxRows[0]?.value ?? 0) + 1;

        const inserted = await tx
          .insert(deliveryTasks)
          .values({
            orderId: current.orderId,
            attemptNo,
            provider: "platform",
            status: "available",
            assigneeType: "courier",
            merchantId: null,
            pickupPointId: input.pickupPointId,
            buildingId: current.buildingId,
            deliveryMethod: current.deliveryMethod,
            deliveryFeeCents: current.deliveryFeeCents,
            availableAt: now,
            availableExpiresAt: new Date(
              now.getTime() + input.availableMinutes * 60 * 1000,
            ),
          })
          .returning({ id: deliveryTasks.id });
        const created = inserted[0];

        if (created === undefined) {
          throw new Error("配送任务改派创建失败");
        }

        newTaskId = created.id;

        await tx.insert(deliveryEvents).values({
          taskId: created.id,
          fromStatus: null,
          toStatus: "available",
          actorType: "system",
          reasonCode: "task_created",
        });

        if (input.audit !== undefined) {
          await writeAuditLogWithTx(tx, input.audit);
        }

        return true;
      });

      if (!applied || newTaskId === null) {
        return null;
      }

      return repository.findTaskById(newTaskId);
    },

    async resolveIssue(input) {
      await getDb()
        .update(deliveryIssueReports)
        .set({
          status: input.status,
          resolutionAction: input.action,
          resolutionNote: input.note,
          resolvedBy: input.resolvedBy,
          resolvedAt: new Date(),
        })
        .where(
          and(
            eq(deliveryIssueReports.taskId, input.taskId),
            inArray(deliveryIssueReports.status, ["open", "reviewing"]),
          ),
        );
    },

    async listExpiredAvailable(now, limit) {
      const rows = await selectTasksWithJoins(
        and(
          eq(deliveryTasks.status, "available"),
          lt(deliveryTasks.availableExpiresAt, now),
        ),
        { order: "available", limit },
      );
      return loadTasks(rows);
    },
  };

  return repository;
}

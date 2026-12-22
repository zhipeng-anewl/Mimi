import { eq } from "drizzle-orm";

import { getDb } from "@/lib/db/client";
import { dormZones } from "@/lib/db/schema";
import type { DeliveryActorType, DeliveryTaskStatus } from "@/lib/db/schema/enums";
import type { AuditLogInput } from "@/lib/modules/audit/audit-log";
import { getConfigService } from "@/lib/modules/config/singleton";
import { notifyInApp } from "@/lib/modules/notifications/service";
import {
  getDeliveryContext,
  getDeliveryContexts,
  transitionOrderToCompleted,
  transitionOrderToDelivering,
  type OrderServiceDependencies,
} from "@/lib/modules/orders/service";
import { DomainError } from "@/lib/shared/errors";
import { logPerf } from "@/lib/shared/perf";

import {
  assertDeliveryTaskTransition,
  type DeliveryTaskAction,
} from "./state-machine";
import type {
  CourierApplicationInput,
  CourierProfileRecord,
  DeliveryAddressContext,
  DeliveryRepository,
  DeliveryTaskRecord,
  TaskDetailView,
  TaskPoolView,
} from "./types";

export interface DeliveryServiceDependencies {
  readonly repository: DeliveryRepository;
  readonly orderDeps: OrderServiceDependencies;
  readonly now?: () => Date;
}

function currentTime(deps: DeliveryServiceDependencies): Date {
  return deps.now?.() ?? new Date();
}

function requireApplicantText(
  value: string,
  label: string,
  maxLength: number,
): string {
  const trimmed = value.trim();

  if (trimmed.length === 0) {
    throw new DomainError("VALIDATION_ERROR", `请填写${label}`, 400);
  }

  if (trimmed.length > maxLength) {
    throw new DomainError(
      "VALIDATION_ERROR",
      `${label}不能超过 ${maxLength} 个字符`,
      400,
    );
  }

  return trimmed;
}

const PHONE_PATTERN = /^[0-9+\-\s]{6,20}$/;

function normalizeCourierApplication(
  input: CourierApplicationInput,
): CourierApplicationInput {
  const phone = requireApplicantText(input.phone, "联系电话", 20);

  if (!PHONE_PATTERN.test(phone)) {
    throw new DomainError("VALIDATION_ERROR", "联系电话格式不正确", 400);
  }

  return {
    realName: requireApplicantText(input.realName, "姓名", 50),
    phone,
    studentNo: requireApplicantText(input.studentNo, "学号", 40),
    school: requireApplicantText(input.school, "学校", 100),
    college: requireApplicantText(input.college, "学院", 100),
    major: requireApplicantText(input.major, "专业", 100),
  };
}

async function requireApprovedCourier(
  userId: string,
  deps: DeliveryServiceDependencies,
): Promise<CourierProfileRecord> {
  const courier = await deps.repository.findCourierByUserId(userId);

  if (courier === null) {
    throw new DomainError("COURIER_NOT_FOUND", "当前账号没有配送员身份", 403);
  }

  if (courier.status !== "approved") {
    throw new DomainError("COURIER_NOT_APPROVED", "配送员资格尚未通过审核", 403);
  }

  return courier;
}

async function loadAddress(
  orderId: string,
  deps: DeliveryServiceDependencies,
): Promise<DeliveryAddressContext> {
  return getDeliveryContext(orderId, deps.orderDeps);
}

async function loadAddresses(
  orderIds: readonly string[],
  deps: DeliveryServiceDependencies,
): Promise<Map<string, DeliveryAddressContext>> {
  const contexts = await getDeliveryContexts(orderIds, deps.orderDeps);
  const result = new Map<string, DeliveryAddressContext>();

  for (const context of contexts) {
    result.set(context.orderId, context);
  }

  return result;
}

function toPoolView(
  task: DeliveryTaskRecord,
  address: DeliveryAddressContext,
): TaskPoolView {
  return {
    id: task.id,
    orderNo: task.orderNo,
    buildingName: task.buildingName,
    floor: address.floor,
    deliveryMethod: task.deliveryMethod,
    deliveryFeeCents: task.deliveryFeeCents,
    courierFeeCents: task.courierFeeCents,
    availableExpiresAt: task.availableExpiresAt?.toISOString() ?? null,
    merchantName: address.merchantName,
  };
}

function toDetailView(
  task: DeliveryTaskRecord,
  address: DeliveryAddressContext,
  reveal: boolean,
): TaskDetailView {
  return {
    ...toPoolView(task, address),
    status: task.status,
    attemptNo: task.attemptNo,
    provider: task.provider,
    assigneeType: task.assigneeType,
    room: reveal ? address.room : null,
    contactName: reveal ? address.contactName : null,
    contactPhoneMasked: reveal ? address.contactPhoneMasked : null,
    remark: reveal ? address.remark : null,
    acceptedAt: task.acceptedAt?.toISOString() ?? null,
    pickedUpAt: task.pickedUpAt?.toISOString() ?? null,
    deliveredAt: task.deliveredAt?.toISOString() ?? null,
    pickupDeadlineAt: null,
    deliveryDeadlineAt: null,
  };
}

export async function applyCourier(
  userId: string,
  input: CourierApplicationInput,
  deps: DeliveryServiceDependencies,
): Promise<CourierProfileRecord> {
  const application = normalizeCourierApplication(input);
  const existing = await deps.repository.findCourierByUserId(userId);

  if (existing !== null) {
    throw new DomainError(
      "COURIER_APPLICATION_EXISTS",
      "该账号已经提交过配送员申请",
      409,
    );
  }

  const zoneId = await getActiveZone();
  const created = await deps.repository.createCourier({
    userId,
    zoneId,
    ...application,
  });

  if (created !== null) {
    return created;
  }

  // 并发重复提交：唯一约束吸收冲突后返回既有申请状态。
  const concurrent = await deps.repository.findCourierByUserId(userId);

  if (concurrent !== null) {
    throw new DomainError(
      "COURIER_APPLICATION_EXISTS",
      "该账号已经提交过配送员申请",
      409,
    );
  }

  throw new DomainError("COURIER_APPLICATION_FAILED", "配送员申请失败", 409);
}

async function getActiveZone(): Promise<string> {
  const rows = await getDb()
    .select({ id: dormZones.id })
    .from(dormZones)
    .where(eq(dormZones.status, "active"))
    .limit(1);
  const zone = rows[0];

  if (zone === undefined) {
    throw new DomainError("ZONE_NOT_CONFIGURED", "当前配送区域尚未配置", 503);
  }

  return zone.id;
}

export async function listCouriers(
  deps: DeliveryServiceDependencies,
): Promise<readonly { courier: CourierProfileRecord; displayName: string | null }[]> {
  return deps.repository.listCouriers();
}

export async function approveCourier(
  courierId: string,
  adminUserId: string,
  deps: DeliveryServiceDependencies,
  audit?: AuditLogInput,
): Promise<void> {
  const courier = await deps.repository.findCourierById(courierId);

  if (courier === null) {
    throw new DomainError("COURIER_NOT_FOUND", "配送员不存在", 404);
  }

  await deps.repository.setCourierStatus(
    courierId,
    "approved",
    adminUserId,
    audit,
  );
}

export async function suspendCourier(
  courierId: string,
  adminUserId: string,
  deps: DeliveryServiceDependencies,
  audit?: AuditLogInput,
): Promise<void> {
  const courier = await deps.repository.findCourierById(courierId);

  if (courier === null) {
    throw new DomainError("COURIER_NOT_FOUND", "配送员不存在", 404);
  }

  await deps.repository.setCourierStatus(
    courierId,
    "suspended",
    adminUserId,
    audit,
  );
}

export async function getCourierProfile(
  userId: string,
  deps: DeliveryServiceDependencies,
): Promise<CourierProfileRecord> {
  const courier = await deps.repository.findCourierByUserId(userId);

  if (courier === null) {
    throw new DomainError("COURIER_NOT_FOUND", "当前账号没有配送员身份", 404);
  }

  return courier;
}

export async function findCourierProfile(
  userId: string,
  deps: DeliveryServiceDependencies,
): Promise<CourierProfileRecord | null> {
  return deps.repository.findCourierByUserId(userId);
}

export async function setAvailability(
  userId: string,
  online: boolean,
  deps: DeliveryServiceDependencies,
): Promise<CourierProfileRecord> {
  const courier = await requireApprovedCourier(userId, deps);

  if (!online) {
    const active = await deps.repository.countActiveTasks(courier.id);

    if (active > 0) {
      throw new DomainError(
        "COURIER_HAS_ACTIVE_TASKS",
        "有进行中任务时不能下线",
        409,
      );
    }
  }

  await deps.repository.setCourierAvailability(
    courier.id,
    online ? "online" : "offline",
    currentTime(deps),
  );

  const updated = await deps.repository.findCourierById(courier.id);
  return updated ?? courier;
}

export async function listTaskPool(
  userId: string,
  deps: DeliveryServiceDependencies,
): Promise<TaskPoolView[]> {
  const startedAt = Date.now();
  const courier = await requireApprovedCourier(userId, deps);

  if (courier.availabilityStatus !== "online") {
    return [];
  }

  const tasks = await deps.repository.listAvailableTasks({
    zoneId: courier.zoneId,
    now: currentTime(deps),
    limit: 50,
  });

  if (tasks.length === 0) {
    return [];
  }

  const addresses = await loadAddresses(
    tasks.map((task) => task.orderId),
    deps,
  );
  const views: TaskPoolView[] = [];

  for (const task of tasks) {
    const address = addresses.get(task.orderId);

    if (address !== undefined) {
      views.push(toPoolView(task, address));
    }
  }

  logPerf("delivery.taskPool", startedAt, `tasks=${tasks.length}`);
  return views;
}

export async function getTask(
  userId: string,
  taskId: string,
  deps: DeliveryServiceDependencies,
): Promise<TaskDetailView> {
  const courier = await requireApprovedCourier(userId, deps);
  const task = await deps.repository.findTaskById(taskId);

  if (task === null) {
    throw new DomainError("TASK_NOT_FOUND", "任务不存在", 404);
  }

  const isOwner = task.courierId === courier.id;
  const address = await loadAddress(task.orderId, deps);

  // 接单前不展示房间号与联系方式；接单后展示履约必需信息。
  return toDetailView(task, address, isOwner);
}

export async function acceptTask(
  userId: string,
  taskId: string,
  deps: DeliveryServiceDependencies,
): Promise<TaskDetailView> {
  const courier = await requireApprovedCourier(userId, deps);

  if (courier.availabilityStatus !== "online") {
    throw new DomainError("COURIER_OFFLINE", "请先上线再接单", 409);
  }

  const task = await deps.repository.findTaskById(taskId);

  if (task === null) {
    throw new DomainError("TASK_NOT_FOUND", "任务不存在", 404);
  }

  assertDeliveryTaskTransition(task.status, "accept", "courier");

  const now = currentTime(deps);

  if (
    task.availableExpiresAt !== null &&
    task.availableExpiresAt <= now
  ) {
    throw new DomainError("TASK_EXPIRED", "任务已过期", 409);
  }

  const limit =
    courier.activeTaskLimit ??
    (await getConfigService().get("delivery.max_active_tasks_per_courier"));
  const active = await deps.repository.countActiveTasks(courier.id);

  if (active >= limit) {
    throw new DomainError(
      "TASK_LIMIT_REACHED",
      "已达同时承接任务上限",
      409,
    );
  }

  const pickupTimeout = await getConfigService().get(
    "delivery.pickup_timeout_minutes",
  );
  const applied = await deps.repository.transitionTask({
    taskId,
    expectedStatus: "available",
    expectedVersion: task.version,
    nextStatus: "accepted",
    set: {
      courierId: courier.id,
      acceptedAt: now,
      pickupDeadlineAt: new Date(
        now.getTime() + pickupTimeout * 60 * 1000,
      ),
    },
    event: {
      actorType: "courier",
      actorId: courier.id,
      reasonCode: "courier_accept",
      reasonText: null,
    },
  });

  if (!applied) {
    throw new DomainError("TASK_ALREADY_ACCEPTED", "任务已被其他配送员承接", 409);
  }

  const address = await loadAddress(task.orderId, deps);
  const updated = await deps.repository.findTaskById(taskId);

  return toDetailView(updated ?? task, address, true);
}

export async function pickupTask(
  userId: string,
  taskId: string,
  deps: DeliveryServiceDependencies,
): Promise<TaskDetailView> {
  const courier = await requireApprovedCourier(userId, deps);
  const task = await requireOwnedTask(courier.id, taskId, deps);

  assertDeliveryTaskTransition(task.status, "pickup", "courier");

  const now = currentTime(deps);
  const deliveryTimeout = await getConfigService().get(
    "delivery.delivery_timeout_minutes",
  );
  const applied = await deps.repository.transitionTask({
    taskId,
    expectedStatus: "accepted",
    expectedVersion: task.version,
    nextStatus: "picked_up",
    set: {
      pickedUpAt: now,
      deliveryDeadlineAt: new Date(
        now.getTime() + deliveryTimeout * 60 * 1000,
      ),
    },
    event: {
      actorType: "courier",
      actorId: courier.id,
      reasonCode: "courier_pickup",
      reasonText: null,
    },
  });

  if (!applied) {
    throw new DomainError("STATE_CONFLICT", "任务状态已变化", 409);
  }

  await transitionOrderToDelivering(
    task.orderId,
    "courier",
    courier.id,
    deps.orderDeps,
  );

  const address = await loadAddress(task.orderId, deps);
  const updated = await deps.repository.findTaskById(taskId);
  return toDetailView(updated ?? task, address, true);
}

export async function startDelivery(
  actorType: DeliveryActorType,
  actorId: string,
  taskId: string,
  deps: DeliveryServiceDependencies,
): Promise<TaskDetailView> {
  const task = await deps.repository.findTaskById(taskId);

  if (task === null) {
    throw new DomainError("TASK_NOT_FOUND", "任务不存在", 404);
  }

  if (actorType === "courier") {
    const courier = await requireApprovedCourier(actorId, deps);

    if (task.courierId !== courier.id) {
      throw new DomainError("TASK_NOT_OWNED", "任务不属于当前配送员", 403);
    }
  } else if (task.merchantId === null) {
    throw new DomainError("TASK_NOT_OWNED", "任务不属于当前商家", 403);
  }

  assertDeliveryTaskTransition(task.status, "start_delivery", actorType);

  const applied = await deps.repository.transitionTask({
    taskId,
    expectedStatus: task.status,
    expectedVersion: task.version,
    nextStatus: "delivering",
    set: {},
    event: {
      actorType,
      actorId,
      reasonCode: "start_delivery",
      reasonText: null,
    },
  });

  if (!applied) {
    throw new DomainError("STATE_CONFLICT", "任务状态已变化", 409);
  }

  // 商家自配送时订单从 ready 进入 delivering；骑手取餐后订单已在 delivering。
  if (actorType === "merchant") {
    await transitionOrderToDelivering(
      task.orderId,
      "merchant",
      task.merchantId,
      deps.orderDeps,
    );
  }

  const address = await loadAddress(task.orderId, deps);
  const updated = await deps.repository.findTaskById(taskId);
  return toDetailView(updated ?? task, address, actorType === "courier");
}

export async function completeTask(
  actorType: DeliveryActorType,
  actorId: string,
  taskId: string,
  deps: DeliveryServiceDependencies,
): Promise<TaskDetailView> {
  const task = await deps.repository.findTaskById(taskId);

  if (task === null) {
    throw new DomainError("TASK_NOT_FOUND", "任务不存在", 404);
  }

  if (actorType === "courier") {
    const courier = await requireApprovedCourier(actorId, deps);

    if (task.courierId !== courier.id) {
      throw new DomainError("TASK_NOT_OWNED", "任务不属于当前配送员", 403);
    }
  } else if (task.merchantId === null) {
    throw new DomainError("TASK_NOT_OWNED", "任务不属于当前商家", 403);
  }

  assertDeliveryTaskTransition(task.status, "complete", actorType);

  const now = currentTime(deps);
  const applied = await deps.repository.transitionTask({
    taskId,
    expectedStatus: "delivering",
    expectedVersion: task.version,
    nextStatus: "completed",
    set: { deliveredAt: now },
    event: {
      actorType,
      actorId,
      reasonCode: "deliver_complete",
      reasonText: null,
    },
  });

  if (!applied) {
    throw new DomainError("STATE_CONFLICT", "任务状态已变化", 409);
  }

  await transitionOrderToCompleted(
    task.orderId,
    actorType,
    actorType === "courier" ? actorId : task.merchantId,
    deps.orderDeps,
  );

  const address = await loadAddress(task.orderId, deps);
  const updated = await deps.repository.findTaskById(taskId);
  return toDetailView(updated ?? task, address, actorType === "courier");
}

export async function reportIssue(
  userId: string,
  taskId: string,
  input: { type: string; description: string },
  deps: DeliveryServiceDependencies,
): Promise<TaskDetailView> {
  const courier = await requireApprovedCourier(userId, deps);
  const task = await requireOwnedTask(courier.id, taskId, deps);

  assertDeliveryTaskTransition(task.status, "report_issue", "courier");

  const applied = await deps.repository.transitionTask({
    taskId,
    expectedStatus: task.status,
    expectedVersion: task.version,
    nextStatus: "issue_pending",
    set: {},
    event: {
      actorType: "courier",
      actorId: courier.id,
      reasonCode: "report_issue",
      reasonText: input.description,
    },
    issue: {
      reporterType: "courier",
      reporterId: courier.id,
      type: input.type,
      description: input.description,
    },
  });

  if (!applied) {
    throw new DomainError("STATE_CONFLICT", "任务状态已变化", 409);
  }

  const address = await loadAddress(task.orderId, deps);
  const updated = await deps.repository.findTaskById(taskId);
  return toDetailView(updated ?? task, address, true);
}

export async function reassignTask(
  taskId: string,
  reason: string,
  availableMinutes: number,
  deps: DeliveryServiceDependencies,
  audit?: AuditLogInput,
): Promise<DeliveryTaskRecord> {
  const task = await deps.repository.findTaskById(taskId);

  if (task === null) {
    throw new DomainError("TASK_NOT_FOUND", "任务不存在", 404);
  }

  const address = await loadAddress(task.orderId, deps);
  const created = await deps.repository.reassignTask({
    currentTaskId: taskId,
    expectedStatus: task.status,
    expectedVersion: task.version,
    reason,
    actorId: audit?.actorId ?? null,
    availableMinutes,
    pickupPointId: address.pickupPointId,
    audit,
  });

  if (created === null) {
    throw new DomainError("STATE_CONFLICT", "任务状态已变化", 409);
  }

  return created;
}

export async function cancelActiveTaskForOrder(
  orderId: string,
  reasonCode: string,
  cancelledBy: DeliveryActorType,
  deps: DeliveryServiceDependencies,
): Promise<void> {
  const task = await deps.repository.findActiveTaskByOrder(orderId);

  if (task === null) {
    return;
  }

  await deps.repository.transitionTask({
    taskId: task.id,
    expectedStatus: task.status,
    expectedVersion: task.version,
    nextStatus: "cancelled",
    set: {
      cancelledAt: currentTime(deps),
      cancelReasonCode: reasonCode,
      cancelledByType: cancelledBy,
    },
    event: {
      actorType: cancelledBy,
      actorId: null,
      reasonCode,
      reasonText: null,
    },
  });
}

export async function expireAvailableTasks(
  deps: DeliveryServiceDependencies,
  limit = 100,
): Promise<number> {
  const expired = await deps.repository.listExpiredAvailable(
    currentTime(deps),
    limit,
  );

  for (const task of expired) {
    await deps.repository.transitionTask({
      taskId: task.id,
      expectedStatus: "available",
      expectedVersion: task.version,
      nextStatus: "expired",
      set: {},
      event: {
        actorType: "system",
        actorId: null,
        reasonCode: "no_courier_timeout",
        reasonText: null,
      },
    });
  }

  return expired.length;
}

export async function findActiveTaskForOrder(
  orderId: string,
  deps: DeliveryServiceDependencies,
): Promise<DeliveryTaskRecord | null> {
  return deps.repository.findActiveTaskByOrder(orderId);
}

export async function listCourierTasks(
  userId: string,
  active: boolean,
  deps: DeliveryServiceDependencies,
): Promise<TaskDetailView[]> {
  const startedAt = Date.now();
  const courier = await requireApprovedCourier(userId, deps);
  const tasks = await deps.repository.listCourierTasks(courier.id, active);

  if (tasks.length === 0) {
    return [];
  }

  const addresses = await loadAddresses(
    tasks.map((task) => task.orderId),
    deps,
  );
  const views: TaskDetailView[] = [];

  for (const task of tasks) {
    const address = addresses.get(task.orderId);

    if (address !== undefined) {
      views.push(toDetailView(task, address, true));
    }
  }

  logPerf("delivery.courierTasks", startedAt, `tasks=${tasks.length}`);
  return views;
}

export async function createPlatformTaskForOrder(
  orderId: string,
  availableMinutes: number,
  deps: DeliveryServiceDependencies,
): Promise<DeliveryTaskRecord> {
  const address = await loadAddress(orderId, deps);
  const attemptNo = await deps.repository.nextAttemptNo(orderId);

  return deps.repository.createTask({
    orderId,
    orderNo: address.orderNo,
    provider: "platform",
    assigneeType: "courier",
    merchantId: null,
    buildingId: address.buildingId,
    buildingName: address.buildingName,
    deliveryMethod: address.deliveryMethod,
    deliveryFeeCents: address.deliveryFeeCents,
    pickupPointId: address.pickupPointId,
    availableMinutes,
    attemptNo,
  });
}

export async function createMerchantSelfTaskForOrder(
  orderId: string,
  deps: DeliveryServiceDependencies,
): Promise<DeliveryTaskRecord> {
  const address = await loadAddress(orderId, deps);
  const attemptNo = await deps.repository.nextAttemptNo(orderId);

  return deps.repository.createTask({
    orderId,
    orderNo: address.orderNo,
    provider: "merchant_self",
    assigneeType: "merchant",
    merchantId: address.merchantId,
    buildingId: address.buildingId,
    buildingName: address.buildingName,
    deliveryMethod: address.deliveryMethod,
    deliveryFeeCents: address.deliveryFeeCents,
    pickupPointId: address.pickupPointId,
    availableMinutes: 0,
    attemptNo,
  });
}

async function requireOwnedTask(
  courierId: string,
  taskId: string,
  deps: DeliveryServiceDependencies,
): Promise<DeliveryTaskRecord> {
  const task = await deps.repository.findTaskById(taskId);

  if (task === null || task.courierId !== courierId) {
    throw new DomainError("TASK_NOT_OWNED", "任务不属于当前配送员", 403);
  }

  return task;
}

export type { DeliveryTaskAction, DeliveryTaskStatus };

import type {
  CourierAvailabilityStatus,
  CourierStatus,
  DeliveryAssigneeType,
  DeliveryMethod,
  DeliveryProvider,
  DeliveryTaskStatus,
} from "@/lib/db/schema/enums";
import type { AuditLogInput } from "@/lib/modules/audit/audit-log";

export interface CourierApplicationInput {
  readonly realName: string;
  readonly phone: string;
  readonly studentNo: string;
  readonly school: string;
  readonly college: string;
  readonly major: string;
}

export interface CourierProfileRecord {
  readonly id: string;
  readonly userId: string;
  readonly zoneId: string;
  readonly status: CourierStatus;
  readonly availabilityStatus: CourierAvailabilityStatus;
  readonly activeTaskLimit: number | null;
  readonly realName: string | null;
  readonly phone: string | null;
  readonly studentNo: string | null;
  readonly school: string | null;
  readonly college: string | null;
  readonly major: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface DeliveryTaskRecord {
  readonly id: string;
  readonly orderId: string;
  readonly orderNo: string;
  readonly attemptNo: number;
  readonly provider: DeliveryProvider;
  readonly status: DeliveryTaskStatus;
  readonly assigneeType: DeliveryAssigneeType;
  readonly courierId: string | null;
  readonly merchantId: string | null;
  readonly buildingId: string;
  readonly buildingName: string;
  readonly deliveryMethod: DeliveryMethod;
  readonly deliveryFeeCents: number;
  readonly courierFeeCents: number | null;
  readonly availableAt: Date | null;
  readonly availableExpiresAt: Date | null;
  readonly acceptedAt: Date | null;
  readonly pickedUpAt: Date | null;
  readonly deliveredAt: Date | null;
  readonly version: number;
  readonly createdAt: Date;
}

export interface TaskCreateInput {
  readonly orderId: string;
  readonly orderNo: string;
  readonly provider: DeliveryProvider;
  readonly assigneeType: DeliveryAssigneeType;
  readonly merchantId: string | null;
  readonly buildingId: string;
  readonly buildingName: string;
  readonly deliveryMethod: DeliveryMethod;
  readonly deliveryFeeCents: number;
  readonly pickupPointId: string | null;
  readonly availableMinutes: number;
}

export interface TaskPoolView {
  readonly id: string;
  readonly orderNo: string;
  readonly buildingName: string;
  readonly floor: number;
  readonly deliveryMethod: DeliveryMethod;
  readonly deliveryFeeCents: number;
  readonly courierFeeCents: number | null;
  readonly availableExpiresAt: string | null;
  readonly merchantName: string;
}

export interface TaskDetailView extends TaskPoolView {
  readonly status: DeliveryTaskStatus;
  readonly attemptNo: number;
  readonly provider: DeliveryProvider;
  readonly assigneeType: DeliveryAssigneeType;
  readonly room: string | null;
  readonly contactName: string | null;
  readonly contactPhoneMasked: string | null;
  readonly remark: string | null;
  readonly acceptedAt: string | null;
  readonly pickedUpAt: string | null;
  readonly deliveredAt: string | null;
  readonly pickupDeadlineAt: string | null;
  readonly deliveryDeadlineAt: string | null;
}

export interface DeliveryAddressContext {
  readonly orderId: string;
  readonly orderNo: string;
  readonly status: string;
  readonly deliveryMethod: DeliveryMethod;
  readonly deliveryProvider: DeliveryProvider;
  readonly deliveryFeeCents: number;
  readonly merchantId: string;
  readonly merchantName: string;
  readonly pickupPointId: string | null;
  readonly buildingId: string;
  readonly buildingName: string;
  readonly floor: number;
  readonly room: string;
  readonly contactName: string;
  readonly contactPhoneMasked: string;
  readonly remark: string;
}

export interface CourierAdminView {
  readonly courier: CourierProfileRecord;
  readonly displayName: string | null;
}

export interface DeliveryRepository {
  findCourierByUserId(userId: string): Promise<CourierProfileRecord | null>;
  listCouriers(): Promise<CourierAdminView[]>;
  findCourierById(courierId: string): Promise<CourierProfileRecord | null>;
  /** 并发安全：唯一约束冲突时返回 null，由应用服务决定返回既有档案还是报错。 */
  createCourier(
    input: { userId: string; zoneId: string } & CourierApplicationInput,
  ): Promise<CourierProfileRecord | null>;
  setCourierStatus(
    courierId: string,
    status: "approved" | "rejected" | "suspended",
    approvedBy: string | null,
    audit?: AuditLogInput,
  ): Promise<void>;
  setCourierAvailability(
    courierId: string,
    availability: CourierAvailabilityStatus,
    at: Date,
  ): Promise<void>;
  findActiveTaskByOrder(orderId: string): Promise<DeliveryTaskRecord | null>;
  findTaskById(taskId: string): Promise<DeliveryTaskRecord | null>;
  nextAttemptNo(orderId: string): Promise<number>;
  createTask(input: TaskCreateInput & { attemptNo: number }): Promise<DeliveryTaskRecord>;
  listAvailableTasks(input: {
    zoneId: string;
    now: Date;
    limit: number;
  }): Promise<DeliveryTaskRecord[]>;
  countActiveTasks(courierId: string): Promise<number>;
  listCourierTasks(
    courierId: string,
    active: boolean,
  ): Promise<DeliveryTaskRecord[]>;
  /** 状态更新、事件（以及可选异常单）在同一事务内完成。 */
  transitionTask(input: {
    taskId: string;
    expectedStatus: DeliveryTaskStatus;
    expectedVersion: number;
    nextStatus: DeliveryTaskStatus;
    set: {
      courierId?: string | null;
      acceptedAt?: Date | null;
      pickedUpAt?: Date | null;
      deliveredAt?: Date | null;
      pickupDeadlineAt?: Date | null;
      deliveryDeadlineAt?: Date | null;
      cancelledAt?: Date | null;
      cancelReasonCode?: string | null;
      cancelledByType?: string | null;
      compensationCents?: number;
    };
    event: {
      actorType: string;
      actorId: string | null;
      reasonCode: string | null;
      reasonText: string | null;
    };
    issue?: {
      reporterType: string;
      reporterId: string | null;
      type: string;
      description: string;
    };
  }): Promise<boolean>;
  /** 改派：取消旧尝试 + 写事件 + 生成新尝试（新任务）在同一事务内完成。 */
  reassignTask(input: {
    currentTaskId: string;
    expectedStatus: DeliveryTaskStatus;
    expectedVersion: number;
    reason: string;
    actorId: string | null;
    availableMinutes: number;
    pickupPointId: string | null;
    audit?: AuditLogInput;
  }): Promise<DeliveryTaskRecord | null>;
  resolveIssue(input: {
    taskId: string;
    action: string;
    note: string | null;
    resolvedBy: string | null;
    status: "resolved" | "rejected";
  }): Promise<void>;
  listExpiredAvailable(now: Date, limit: number): Promise<DeliveryTaskRecord[]>;
}

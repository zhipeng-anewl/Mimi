import type {
  DeliveryTaskStatus,
} from "@/lib/db/schema/enums";
import { DELIVERY_TASK_STATUSES } from "@/lib/db/schema/enums";
import { DomainError } from "@/lib/shared/errors";

export { DELIVERY_TASK_STATUSES };
export type { DeliveryTaskStatus };

export const DELIVERY_TASK_ACTORS = [
  "courier",
  "merchant",
  "customer",
  "admin",
  "system",
] as const;

export type DeliveryTaskActor = (typeof DELIVERY_TASK_ACTORS)[number];

export const DELIVERY_TASK_ACTIONS = [
  "accept",
  "expire",
  "cancel",
  "pickup",
  "start_delivery",
  "complete",
  "report_issue",
  "resolve_issue_resume",
  "resolve_issue_cancel",
  "resolve_issue_complete",
] as const;

export type DeliveryTaskAction = (typeof DELIVERY_TASK_ACTIONS)[number];

export interface DeliveryTaskTransition {
  readonly from: DeliveryTaskStatus;
  readonly action: DeliveryTaskAction;
  readonly actors: readonly DeliveryTaskActor[];
  readonly to: DeliveryTaskStatus;
}

export const DELIVERY_TASK_TRANSITIONS: readonly DeliveryTaskTransition[] = [
  {
    from: "available",
    action: "accept",
    actors: ["courier"],
    to: "accepted",
  },
  {
    from: "available",
    action: "expire",
    actors: ["system"],
    to: "expired",
  },
  {
    from: "available",
    action: "cancel",
    actors: ["merchant", "customer", "admin", "system"],
    to: "cancelled",
  },
  {
    from: "accepted",
    action: "pickup",
    actors: ["courier", "merchant"],
    to: "picked_up",
  },
  {
    from: "accepted",
    action: "start_delivery",
    actors: ["merchant"],
    to: "delivering",
  },
  {
    from: "accepted",
    action: "report_issue",
    actors: ["courier", "merchant"],
    to: "issue_pending",
  },
  {
    from: "accepted",
    action: "cancel",
    actors: ["admin", "system"],
    to: "cancelled",
  },
  {
    from: "picked_up",
    action: "start_delivery",
    actors: ["courier", "merchant"],
    to: "delivering",
  },
  {
    from: "picked_up",
    action: "report_issue",
    actors: ["courier", "merchant"],
    to: "issue_pending",
  },
  {
    from: "picked_up",
    action: "cancel",
    actors: ["admin"],
    to: "cancelled",
  },
  {
    from: "delivering",
    action: "complete",
    actors: ["courier", "merchant"],
    to: "completed",
  },
  {
    from: "delivering",
    action: "report_issue",
    actors: ["courier", "merchant"],
    to: "issue_pending",
  },
  {
    from: "delivering",
    action: "cancel",
    actors: ["admin"],
    to: "cancelled",
  },
  {
    from: "issue_pending",
    action: "resolve_issue_resume",
    actors: ["admin", "system"],
    to: "delivering",
  },
  {
    from: "issue_pending",
    action: "resolve_issue_cancel",
    actors: ["admin", "system"],
    to: "cancelled",
  },
  {
    from: "issue_pending",
    action: "resolve_issue_complete",
    actors: ["admin", "system"],
    to: "completed",
  },
];

export function findDeliveryTaskTransition(
  from: DeliveryTaskStatus,
  action: DeliveryTaskAction,
  actor: DeliveryTaskActor,
): DeliveryTaskTransition | null {
  return (
    DELIVERY_TASK_TRANSITIONS.find(
      (transition) =>
        transition.from === from &&
        transition.action === action &&
        transition.actors.includes(actor),
    ) ?? null
  );
}

export function canDeliveryTaskTransition(
  from: DeliveryTaskStatus,
  action: DeliveryTaskAction,
  actor: DeliveryTaskActor,
): boolean {
  return findDeliveryTaskTransition(from, action, actor) !== null;
}

export function assertDeliveryTaskTransition(
  from: DeliveryTaskStatus,
  action: DeliveryTaskAction,
  actor: DeliveryTaskActor,
): DeliveryTaskTransition {
  const transition = findDeliveryTaskTransition(from, action, actor);

  if (transition === null) {
    throw new DomainError(
      "INVALID_TASK_TRANSITION",
      `配送任务状态 ${from} 不允许角色 ${actor} 执行 ${action}`,
      409,
    );
  }

  return transition;
}

import { DomainError } from "@/lib/shared/errors";

export const ORDER_STATUSES = [
  "pending_payment",
  "pending_acceptance",
  "preparing",
  "ready",
  "delivering",
  "completed",
  "cancelled",
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_ACTORS = [
  "customer",
  "merchant",
  "courier",
  "admin",
  "system",
  "payment_provider",
] as const;

export type OrderActor = (typeof ORDER_ACTORS)[number];

export const ORDER_ACTIONS = [
  "payment_succeeded",
  "customer_cancel",
  "payment_timeout",
  "merchant_accept",
  "merchant_reject",
  "accept_timeout",
  "merchant_ready",
  "cancel",
  "admin_force_cancel",
  "courier_pickup",
  "merchant_start_delivery",
  "deliver_complete",
] as const;

export type OrderAction = (typeof ORDER_ACTIONS)[number];

export interface OrderTransition {
  readonly from: OrderStatus;
  readonly action: OrderAction;
  readonly actors: readonly OrderActor[];
  readonly to: OrderStatus;
}

export const ORDER_TRANSITIONS: readonly OrderTransition[] = [
  {
    from: "pending_payment",
    action: "payment_succeeded",
    actors: ["system", "payment_provider"],
    to: "pending_acceptance",
  },
  {
    from: "pending_payment",
    action: "customer_cancel",
    actors: ["customer"],
    to: "cancelled",
  },
  {
    from: "pending_payment",
    action: "payment_timeout",
    actors: ["system"],
    to: "cancelled",
  },
  {
    from: "pending_acceptance",
    action: "merchant_accept",
    actors: ["merchant"],
    to: "preparing",
  },
  {
    from: "pending_acceptance",
    action: "merchant_reject",
    actors: ["merchant"],
    to: "cancelled",
  },
  {
    from: "pending_acceptance",
    action: "accept_timeout",
    actors: ["system"],
    to: "cancelled",
  },
  {
    from: "pending_acceptance",
    action: "customer_cancel",
    actors: ["customer"],
    to: "cancelled",
  },
  {
    from: "pending_acceptance",
    action: "admin_force_cancel",
    actors: ["admin"],
    to: "cancelled",
  },
  {
    from: "preparing",
    action: "merchant_ready",
    actors: ["merchant"],
    to: "ready",
  },
  {
    from: "preparing",
    action: "cancel",
    actors: ["customer", "merchant", "admin"],
    to: "cancelled",
  },
  {
    from: "ready",
    action: "courier_pickup",
    actors: ["courier"],
    to: "delivering",
  },
  {
    from: "ready",
    action: "merchant_start_delivery",
    actors: ["merchant"],
    to: "delivering",
  },
  {
    from: "ready",
    action: "admin_force_cancel",
    actors: ["admin"],
    to: "cancelled",
  },
  {
    from: "delivering",
    action: "deliver_complete",
    actors: ["courier", "merchant"],
    to: "completed",
  },
  {
    from: "delivering",
    action: "admin_force_cancel",
    actors: ["admin"],
    to: "cancelled",
  },
];

export function findOrderTransition(
  from: OrderStatus,
  action: OrderAction,
  actor: OrderActor,
): OrderTransition | null {
  return (
    ORDER_TRANSITIONS.find(
      (transition) =>
        transition.from === from &&
        transition.action === action &&
        transition.actors.includes(actor),
    ) ?? null
  );
}

export function canOrderTransition(
  from: OrderStatus,
  action: OrderAction,
  actor: OrderActor,
): boolean {
  return findOrderTransition(from, action, actor) !== null;
}

export function assertOrderTransition(
  from: OrderStatus,
  action: OrderAction,
  actor: OrderActor,
): OrderTransition {
  const transition = findOrderTransition(from, action, actor);

  if (transition === null) {
    throw new DomainError(
      "INVALID_STATE_TRANSITION",
      `订单状态 ${from} 不允许角色 ${actor} 执行 ${action}`,
      409,
    );
  }

  return transition;
}

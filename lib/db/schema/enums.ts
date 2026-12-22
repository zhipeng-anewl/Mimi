export const USER_STATUSES = ["active", "disabled"] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const USER_ROLES = ["customer", "merchant", "courier", "admin"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const USER_ROLE_STATUSES = ["pending", "active", "suspended"] as const;
export type UserRoleStatus = (typeof USER_ROLE_STATUSES)[number];

export const ADMIN_ROLES = [
  "super_admin",
  "operations",
  "finance",
  "support",
] as const;
export type AdminRole = (typeof ADMIN_ROLES)[number];

export const ADMIN_STATUSES = ["active", "disabled"] as const;
export type AdminStatus = (typeof ADMIN_STATUSES)[number];

export const SESSION_CLIENTS = ["mini_program", "admin_web"] as const;
export type SessionClient = (typeof SESSION_CLIENTS)[number];

export const MERCHANT_STATUSES = [
  "pending",
  "active",
  "suspended",
  "closed",
  "rejected",
] as const;
export type MerchantStatus = (typeof MERCHANT_STATUSES)[number];

export const MERCHANT_STAFF_ROLES = ["owner", "operator"] as const;
export type MerchantStaffRole = (typeof MERCHANT_STAFF_ROLES)[number];

export const MERCHANT_STAFF_STATUSES = [
  "pending",
  "active",
  "suspended",
] as const;
export type MerchantStaffStatus = (typeof MERCHANT_STAFF_STATUSES)[number];

export const PRODUCT_STATUSES = ["draft", "active", "hidden"] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];

export const PRODUCT_SKU_STATUSES = [
  "active",
  "sold_out",
  "hidden",
] as const;
export type ProductSkuStatus = (typeof PRODUCT_SKU_STATUSES)[number];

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

export const ORDER_PAYMENT_STATUSES = [
  "unpaid",
  "pending",
  "paid",
  "refunding",
  "refunded",
  "failed",
] as const;
export type OrderPaymentStatus = (typeof ORDER_PAYMENT_STATUSES)[number];

export const DELIVERY_METHODS = ["downstairs", "door"] as const;
export type DeliveryMethod = (typeof DELIVERY_METHODS)[number];

export const DELIVERY_PROVIDERS = ["platform", "merchant_self"] as const;
export type DeliveryProvider = (typeof DELIVERY_PROVIDERS)[number];

export const ORDER_ACTOR_TYPES = [
  "customer",
  "merchant",
  "courier",
  "admin",
  "system",
  "payment_provider",
] as const;
export type OrderActorType = (typeof ORDER_ACTOR_TYPES)[number];

export const INVENTORY_RESERVATION_STATUSES = [
  "reserved",
  "consumed",
  "released",
  "restored",
] as const;
export type InventoryReservationStatus =
  (typeof INVENTORY_RESERVATION_STATUSES)[number];

export const MERCHANT_SUB_MCH_STATUSES = [
  "pending",
  "active",
  "rejected",
  "disabled",
] as const;
export type MerchantSubMchStatus =
  (typeof MERCHANT_SUB_MCH_STATUSES)[number];

export const PAYMENT_TRANSACTION_STATUSES = [
  "created",
  "pending",
  "paid",
  "closed",
  "failed",
] as const;
export type PaymentTransactionStatus =
  (typeof PAYMENT_TRANSACTION_STATUSES)[number];

export const REFUND_TRANSACTION_STATUSES = [
  "created",
  "processing",
  "succeeded",
  "failed",
  "closed",
] as const;
export type RefundTransactionStatus =
  (typeof REFUND_TRANSACTION_STATUSES)[number];

export const PAYMENT_EXCEPTION_TYPES = [
  "late_payment",
  "duplicate_payment",
  "amount_mismatch",
  "callback_missing",
  "refund_mismatch",
] as const;
export type PaymentExceptionType =
  (typeof PAYMENT_EXCEPTION_TYPES)[number];

export const PAYMENT_EXCEPTION_STATUSES = [
  "open",
  "auto_refunding",
  "resolved",
  "ignored",
] as const;
export type PaymentExceptionStatus =
  (typeof PAYMENT_EXCEPTION_STATUSES)[number];

export const DELIVERY_TASK_STATUSES = [
  "available",
  "accepted",
  "picked_up",
  "delivering",
  "completed",
  "cancelled",
  "issue_pending",
  "expired",
] as const;
export type DeliveryTaskStatus = (typeof DELIVERY_TASK_STATUSES)[number];

export const COURIER_STATUSES = [
  "pending",
  "approved",
  "rejected",
  "suspended",
] as const;
export type CourierStatus = (typeof COURIER_STATUSES)[number];

export const COURIER_AVAILABILITY_STATUSES = ["online", "offline"] as const;
export type CourierAvailabilityStatus =
  (typeof COURIER_AVAILABILITY_STATUSES)[number];

export const DELIVERY_ASSIGNEE_TYPES = ["courier", "merchant"] as const;
export type DeliveryAssigneeType = (typeof DELIVERY_ASSIGNEE_TYPES)[number];

export const DELIVERY_ACTOR_TYPES = [
  "courier",
  "merchant",
  "customer",
  "admin",
  "system",
] as const;
export type DeliveryActorType = (typeof DELIVERY_ACTOR_TYPES)[number];

export const DELIVERY_ISSUE_STATUSES = [
  "open",
  "reviewing",
  "resolved",
  "rejected",
  "closed",
] as const;
export type DeliveryIssueStatus = (typeof DELIVERY_ISSUE_STATUSES)[number];

export const DELIVERY_ISSUE_RESOLUTION_ACTIONS = [
  "resume",
  "reassign",
  "merchant_self",
  "cancel_refund",
  "no_action",
] as const;
export type DeliveryIssueResolutionAction =
  (typeof DELIVERY_ISSUE_RESOLUTION_ACTIONS)[number];

export const CANCELLED_BY_TYPES = [
  "customer",
  "merchant",
  "courier",
  "admin",
  "system",
] as const;
export type CancelledByType = (typeof CANCELLED_BY_TYPES)[number];

export const AGREEMENT_TYPES = ["user", "privacy", "merchant", "courier"] as const;
export type AgreementType = (typeof AGREEMENT_TYPES)[number];

export const AGREEMENT_STATUSES = ["draft", "published", "retired"] as const;
export type AgreementStatus = (typeof AGREEMENT_STATUSES)[number];

export const CAMPUS_STATUSES = ["active", "disabled"] as const;
export type CampusStatus = (typeof CAMPUS_STATUSES)[number];

export const DORM_ZONE_STATUSES = ["active", "disabled"] as const;
export type DormZoneStatus = (typeof DORM_ZONE_STATUSES)[number];

export const DORM_BUILDING_STATUSES = ["active", "disabled"] as const;
export type DormBuildingStatus = (typeof DORM_BUILDING_STATUSES)[number];

export const PICKUP_POINT_STATUSES = ["active", "disabled"] as const;
export type PickupPointStatus = (typeof PICKUP_POINT_STATUSES)[number];

export const USER_ADDRESS_STATUSES = ["active", "disabled"] as const;
export type UserAddressStatus = (typeof USER_ADDRESS_STATUSES)[number];

export const CONFIG_VALUE_TYPES = [
  "integer",
  "boolean",
  "decimal",
  "string",
  "json",
] as const;
export type ConfigValueType = (typeof CONFIG_VALUE_TYPES)[number];

export const NOTIFICATION_CHANNELS = ["in_app", "wechat_subscribe"] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

export const NOTIFICATION_STATUSES = [
  "pending",
  "sent",
  "failed",
  "cancelled",
] as const;
export type NotificationStatus = (typeof NOTIFICATION_STATUSES)[number];

export const FILE_PURPOSES = [
  "product_image",
  "merchant_logo",
  "qualification",
  "after_sale_evidence",
] as const;
export type FilePurpose = (typeof FILE_PURPOSES)[number];

export const FILE_BUCKETS = ["public_assets", "private_evidence"] as const;
export type FileBucket = (typeof FILE_BUCKETS)[number];

export const FILE_STATUSES = ["pending", "ready", "rejected", "deleted"] as const;
export type FileStatus = (typeof FILE_STATUSES)[number];

export const AUDIT_ACTOR_ROLES = [
  "customer",
  "merchant",
  "courier",
  "admin",
  "system",
] as const;
export type AuditActorRole = (typeof AUDIT_ACTOR_ROLES)[number];

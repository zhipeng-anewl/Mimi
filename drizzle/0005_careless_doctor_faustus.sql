CREATE TABLE "courier_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"zone_id" uuid NOT NULL,
	"status" varchar(20) DEFAULT 'pending' NOT NULL,
	"availability_status" varchar(20) DEFAULT 'offline' NOT NULL,
	"active_task_limit" integer,
	"approved_by" uuid,
	"approved_at" timestamp with time zone,
	"last_online_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "courier_profiles_user_id_unique" UNIQUE("user_id"),
	CONSTRAINT "courier_profiles_status_check" CHECK ("courier_profiles"."status" in ('pending', 'approved', 'rejected', 'suspended')),
	CONSTRAINT "courier_profiles_availability_check" CHECK ("courier_profiles"."availability_status" in ('online', 'offline')),
	CONSTRAINT "courier_profiles_limit_check" CHECK ("courier_profiles"."active_task_limit" IS NULL OR "courier_profiles"."active_task_limit" > 0)
);
--> statement-breakpoint
CREATE TABLE "delivery_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"task_id" uuid NOT NULL,
	"from_status" varchar(24),
	"to_status" varchar(24) NOT NULL,
	"actor_type" varchar(20) NOT NULL,
	"actor_id" uuid,
	"reason_code" varchar(40),
	"reason_text" text,
	"request_id" varchar(80),
	"metadata" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "delivery_events_actor_check" CHECK ("delivery_events"."actor_type" in ('courier', 'merchant', 'customer', 'admin', 'system'))
);
--> statement-breakpoint
CREATE TABLE "delivery_issue_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"task_id" uuid NOT NULL,
	"reporter_type" varchar(20) NOT NULL,
	"reporter_id" uuid,
	"type" varchar(40) NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"evidence_file_id" uuid,
	"status" varchar(20) DEFAULT 'open' NOT NULL,
	"resolution_action" varchar(30),
	"resolution_note" text,
	"resolved_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone,
	CONSTRAINT "delivery_issue_status_check" CHECK ("delivery_issue_reports"."status" in ('open', 'reviewing', 'resolved', 'rejected', 'closed')),
	CONSTRAINT "delivery_issue_resolution_check" CHECK ("delivery_issue_reports"."resolution_action" IS NULL OR "delivery_issue_reports"."resolution_action" IN ('resume','reassign','merchant_self','cancel_refund','no_action')),
	CONSTRAINT "delivery_issue_reporter_check" CHECK ("delivery_issue_reports"."reporter_type" in ('courier', 'merchant', 'customer', 'admin', 'system'))
);
--> statement-breakpoint
CREATE TABLE "delivery_tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"attempt_no" integer DEFAULT 1 NOT NULL,
	"provider" varchar(20) NOT NULL,
	"status" varchar(24) DEFAULT 'available' NOT NULL,
	"assignee_type" varchar(20) NOT NULL,
	"courier_id" uuid,
	"merchant_id" uuid,
	"pickup_point_id" uuid,
	"building_id" uuid NOT NULL,
	"delivery_method" varchar(20) NOT NULL,
	"delivery_fee_cents" bigint DEFAULT 0 NOT NULL,
	"courier_fee_cents" bigint,
	"compensation_cents" bigint DEFAULT 0 NOT NULL,
	"distance_m" integer,
	"available_at" timestamp with time zone,
	"available_expires_at" timestamp with time zone,
	"accepted_at" timestamp with time zone,
	"pickup_deadline_at" timestamp with time zone,
	"picked_up_at" timestamp with time zone,
	"delivery_deadline_at" timestamp with time zone,
	"delivered_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"cancel_reason_code" varchar(40),
	"cancelled_by_type" varchar(20),
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "delivery_tasks_status_check" CHECK ("delivery_tasks"."status" in ('available', 'accepted', 'picked_up', 'delivering', 'completed', 'cancelled', 'issue_pending', 'expired')),
	CONSTRAINT "delivery_tasks_provider_check" CHECK ("delivery_tasks"."provider" in ('platform', 'merchant_self')),
	CONSTRAINT "delivery_tasks_assignee_check" CHECK ("delivery_tasks"."assignee_type" in ('courier', 'merchant')),
	CONSTRAINT "delivery_tasks_method_check" CHECK ("delivery_tasks"."delivery_method" in ('downstairs', 'door')),
	CONSTRAINT "delivery_tasks_cancelled_by_check" CHECK ("delivery_tasks"."cancelled_by_type" IS NULL OR "delivery_tasks"."cancelled_by_type" IN ('customer','merchant','courier','admin','system')),
	CONSTRAINT "delivery_tasks_attempt_check" CHECK ("delivery_tasks"."attempt_no" > 0)
);
--> statement-breakpoint
ALTER TABLE "courier_profiles" ADD CONSTRAINT "courier_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "courier_profiles" ADD CONSTRAINT "courier_profiles_zone_id_dorm_zones_id_fk" FOREIGN KEY ("zone_id") REFERENCES "public"."dorm_zones"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "courier_profiles" ADD CONSTRAINT "courier_profiles_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_events" ADD CONSTRAINT "delivery_events_task_id_delivery_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."delivery_tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_issue_reports" ADD CONSTRAINT "delivery_issue_reports_task_id_delivery_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."delivery_tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_issue_reports" ADD CONSTRAINT "delivery_issue_reports_evidence_file_id_files_id_fk" FOREIGN KEY ("evidence_file_id") REFERENCES "public"."files"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_issue_reports" ADD CONSTRAINT "delivery_issue_reports_resolved_by_users_id_fk" FOREIGN KEY ("resolved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_tasks" ADD CONSTRAINT "delivery_tasks_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_tasks" ADD CONSTRAINT "delivery_tasks_courier_id_courier_profiles_id_fk" FOREIGN KEY ("courier_id") REFERENCES "public"."courier_profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_tasks" ADD CONSTRAINT "delivery_tasks_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_tasks" ADD CONSTRAINT "delivery_tasks_pickup_point_id_pickup_points_id_fk" FOREIGN KEY ("pickup_point_id") REFERENCES "public"."pickup_points"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_tasks" ADD CONSTRAINT "delivery_tasks_building_id_dorm_buildings_id_fk" FOREIGN KEY ("building_id") REFERENCES "public"."dorm_buildings"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "courier_profiles_status_idx" ON "courier_profiles" USING btree ("status");--> statement-breakpoint
CREATE INDEX "courier_profiles_zone_status_idx" ON "courier_profiles" USING btree ("zone_id","status");--> statement-breakpoint
CREATE INDEX "delivery_events_task_idx" ON "delivery_events" USING btree ("task_id","created_at");--> statement-breakpoint
CREATE INDEX "delivery_issue_task_idx" ON "delivery_issue_reports" USING btree ("task_id");--> statement-breakpoint
CREATE INDEX "delivery_issue_status_idx" ON "delivery_issue_reports" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "delivery_tasks_order_attempt_unique" ON "delivery_tasks" USING btree ("order_id","attempt_no");--> statement-breakpoint
CREATE UNIQUE INDEX "delivery_tasks_single_active_unique" ON "delivery_tasks" USING btree ("order_id") WHERE "delivery_tasks"."status" IN ('available','accepted','picked_up','delivering','issue_pending');--> statement-breakpoint
CREATE INDEX "delivery_tasks_status_expires_idx" ON "delivery_tasks" USING btree ("status","available_expires_at");--> statement-breakpoint
CREATE INDEX "delivery_tasks_courier_status_idx" ON "delivery_tasks" USING btree ("courier_id","status");--> statement-breakpoint
CREATE INDEX "delivery_tasks_merchant_status_idx" ON "delivery_tasks" USING btree ("merchant_id","status");--> statement-breakpoint
CREATE INDEX "delivery_tasks_order_idx" ON "delivery_tasks" USING btree ("order_id");
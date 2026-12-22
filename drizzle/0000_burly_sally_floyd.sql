CREATE TABLE "campuses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(120) NOT NULL,
	"status" varchar(20) DEFAULT 'active' NOT NULL,
	"timezone" varchar(64) DEFAULT 'Asia/Shanghai' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "campuses_status_check" CHECK ("campuses"."status" in ('active', 'disabled'))
);
--> statement-breakpoint
CREATE TABLE "dorm_buildings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"zone_id" uuid NOT NULL,
	"name" varchar(80) NOT NULL,
	"floor_count" smallint NOT NULL,
	"latitude" numeric(9, 6),
	"longitude" numeric(9, 6),
	"downstairs_enabled" boolean DEFAULT true NOT NULL,
	"door_enabled" boolean DEFAULT false NOT NULL,
	"pickup_point_id" uuid,
	"status" varchar(20) DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dorm_buildings_status_check" CHECK ("dorm_buildings"."status" in ('active', 'disabled')),
	CONSTRAINT "dorm_buildings_floor_count_check" CHECK ("dorm_buildings"."floor_count" > 0)
);
--> statement-breakpoint
CREATE TABLE "dorm_zones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"campus_id" uuid NOT NULL,
	"name" varchar(120) NOT NULL,
	"status" varchar(20) DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dorm_zones_status_check" CHECK ("dorm_zones"."status" in ('active', 'disabled'))
);
--> statement-breakpoint
CREATE TABLE "pickup_points" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"zone_id" uuid NOT NULL,
	"name" varchar(120) NOT NULL,
	"latitude" numeric(9, 6),
	"longitude" numeric(9, 6),
	"status" varchar(20) DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pickup_points_status_check" CHECK ("pickup_points"."status" in ('active', 'disabled'))
);
--> statement-breakpoint
CREATE TABLE "user_addresses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"building_id" uuid NOT NULL,
	"floor" smallint NOT NULL,
	"room" varchar(30) NOT NULL,
	"contact_name" varchar(80) NOT NULL,
	"phone_ciphertext" text NOT NULL,
	"phone_iv" text NOT NULL,
	"pii_key_version" smallint DEFAULT 1 NOT NULL,
	"phone_last4" char(4) NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"status" varchar(20) DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_addresses_status_check" CHECK ("user_addresses"."status" in ('active', 'disabled')),
	CONSTRAINT "user_addresses_floor_check" CHECK ("user_addresses"."floor" > 0)
);
--> statement-breakpoint
CREATE TABLE "admin_credentials" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"username" varchar(64) NOT NULL,
	"password_hash" text NOT NULL,
	"password_algorithm" varchar(20) DEFAULT 'argon2id' NOT NULL,
	"password_changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"must_change_password" boolean DEFAULT true NOT NULL,
	"totp_secret_ciphertext" text,
	"totp_secret_iv" text,
	"totp_key_version" smallint DEFAULT 1 NOT NULL,
	"totp_enabled" boolean DEFAULT false NOT NULL,
	"last_totp_step" bigint,
	"admin_role" varchar(20) NOT NULL,
	"failed_attempts" integer DEFAULT 0 NOT NULL,
	"locked_until" timestamp with time zone,
	"last_login_at" timestamp with time zone,
	"status" varchar(20) DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "admin_credentials_user_id_unique" UNIQUE("user_id"),
	CONSTRAINT "admin_credentials_username_unique" UNIQUE("username"),
	CONSTRAINT "admin_credentials_role_check" CHECK ("admin_credentials"."admin_role" in ('super_admin', 'operations', 'finance', 'support')),
	CONSTRAINT "admin_credentials_status_check" CHECK ("admin_credentials"."status" in ('active', 'disabled')),
	CONSTRAINT "admin_credentials_totp_check" CHECK ("admin_credentials"."totp_enabled" = false OR ("admin_credentials"."totp_secret_ciphertext" IS NOT NULL AND "admin_credentials"."totp_secret_iv" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "user_agreements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"agreement_type" varchar(20) NOT NULL,
	"version" varchar(40) NOT NULL,
	"agreed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ip_hash" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_agreements_type_check" CHECK ("user_agreements"."agreement_type" in ('user', 'privacy', 'merchant', 'courier'))
);
--> statement-breakpoint
CREATE TABLE "user_roles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"role" varchar(20) NOT NULL,
	"status" varchar(20) DEFAULT 'pending' NOT NULL,
	"approved_by" uuid,
	"approved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_roles_role_check" CHECK ("user_roles"."role" in ('customer', 'merchant', 'courier', 'admin')),
	CONSTRAINT "user_roles_status_check" CHECK ("user_roles"."status" in ('pending', 'active', 'suspended'))
);
--> statement-breakpoint
CREATE TABLE "user_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"active_role" varchar(20) NOT NULL,
	"client" varchar(20) NOT NULL,
	"csrf_token_hash" text,
	"mfa_verified_at" timestamp with time zone,
	"last_reauth_at" timestamp with time zone,
	"last_seen_at" timestamp with time zone,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"revoked_reason" varchar(40),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_sessions_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "user_sessions_role_check" CHECK ("user_sessions"."active_role" in ('customer', 'merchant', 'courier', 'admin')),
	CONSTRAINT "user_sessions_client_check" CHECK ("user_sessions"."client" in ('mini_program', 'admin_web'))
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"display_name" varchar(80),
	"phone_ciphertext" text,
	"phone_iv" text,
	"pii_key_version" smallint DEFAULT 1 NOT NULL,
	"phone_last4" char(4),
	"status" varchar(20) DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_status_check" CHECK ("users"."status" in ('active', 'disabled'))
);
--> statement-breakpoint
CREATE TABLE "wechat_identities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"app_id" varchar(64) NOT NULL,
	"openid" varchar(128) NOT NULL,
	"unionid" varchar(128),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "agreement_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agreement_type" varchar(20) NOT NULL,
	"version" varchar(40) NOT NULL,
	"content_url" text NOT NULL,
	"status" varchar(20) DEFAULT 'draft' NOT NULL,
	"published_at" timestamp with time zone,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agreement_versions_type_check" CHECK ("agreement_versions"."agreement_type" in ('user', 'privacy', 'merchant', 'courier')),
	CONSTRAINT "agreement_versions_status_check" CHECK ("agreement_versions"."status" in ('draft', 'published', 'retired'))
);
--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_id" uuid,
	"actor_role" varchar(20) NOT NULL,
	"action" varchar(80) NOT NULL,
	"resource_type" varchar(60) NOT NULL,
	"resource_id" text,
	"reason_code" varchar(40),
	"reason_text" text,
	"before_data" jsonb,
	"after_data" jsonb,
	"request_id" varchar(80),
	"session_id" uuid,
	"ip_hash" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "audit_logs_actor_role_check" CHECK ("audit_logs"."actor_role" in ('customer', 'merchant', 'courier', 'admin', 'system'))
);
--> statement-breakpoint
CREATE TABLE "feature_flags" (
	"key" varchar(80) PRIMARY KEY NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"rollout" smallint DEFAULT 100 NOT NULL,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "feature_flags_rollout_check" CHECK ("feature_flags"."rollout" >= 0 AND "feature_flags"."rollout" <= 100)
);
--> statement-breakpoint
CREATE TABLE "files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" uuid NOT NULL,
	"purpose" varchar(32) NOT NULL,
	"bucket" varchar(32) NOT NULL,
	"object_key" text NOT NULL,
	"content_type" varchar(80) NOT NULL,
	"size_bytes" bigint NOT NULL,
	"sha256" char(64),
	"status" varchar(20) DEFAULT 'pending' NOT NULL,
	"verified_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "files_object_key_unique" UNIQUE("object_key"),
	CONSTRAINT "files_purpose_check" CHECK ("files"."purpose" in ('product_image', 'merchant_logo', 'qualification', 'after_sale_evidence')),
	CONSTRAINT "files_bucket_check" CHECK ("files"."bucket" in ('public_assets', 'private_evidence')),
	CONSTRAINT "files_status_check" CHECK ("files"."status" in ('pending', 'ready', 'rejected', 'deleted')),
	CONSTRAINT "files_size_check" CHECK ("files"."size_bytes" >= 0)
);
--> statement-breakpoint
CREATE TABLE "notification_templates" (
	"template_key" varchar(80) PRIMARY KEY NOT NULL,
	"channel" varchar(30) NOT NULL,
	"wechat_template_id" varchar(128),
	"title" varchar(120) NOT NULL,
	"body_template" text NOT NULL,
	"version" bigint DEFAULT 1 NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notification_templates_channel_check" CHECK ("notification_templates"."channel" in ('in_app', 'wechat_subscribe'))
);
--> statement-breakpoint
CREATE TABLE "platform_settings" (
	"key" varchar(80) PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"value_type" varchar(20) NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"version" bigint DEFAULT 1 NOT NULL,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "platform_settings_value_type_check" CHECK ("platform_settings"."value_type" in ('integer', 'boolean', 'decimal', 'string', 'json'))
);
--> statement-breakpoint
ALTER TABLE "dorm_buildings" ADD CONSTRAINT "dorm_buildings_zone_id_dorm_zones_id_fk" FOREIGN KEY ("zone_id") REFERENCES "public"."dorm_zones"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dorm_buildings" ADD CONSTRAINT "dorm_buildings_pickup_point_id_pickup_points_id_fk" FOREIGN KEY ("pickup_point_id") REFERENCES "public"."pickup_points"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dorm_zones" ADD CONSTRAINT "dorm_zones_campus_id_campuses_id_fk" FOREIGN KEY ("campus_id") REFERENCES "public"."campuses"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pickup_points" ADD CONSTRAINT "pickup_points_zone_id_dorm_zones_id_fk" FOREIGN KEY ("zone_id") REFERENCES "public"."dorm_zones"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_addresses" ADD CONSTRAINT "user_addresses_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_addresses" ADD CONSTRAINT "user_addresses_building_id_dorm_buildings_id_fk" FOREIGN KEY ("building_id") REFERENCES "public"."dorm_buildings"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admin_credentials" ADD CONSTRAINT "admin_credentials_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_agreements" ADD CONSTRAINT "user_agreements_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_sessions" ADD CONSTRAINT "user_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wechat_identities" ADD CONSTRAINT "wechat_identities_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agreement_versions" ADD CONSTRAINT "agreement_versions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feature_flags" ADD CONSTRAINT "feature_flags_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_settings" ADD CONSTRAINT "platform_settings_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "campuses_single_active_unique" ON "campuses" USING btree ("status") WHERE "campuses"."status" = 'active';--> statement-breakpoint
CREATE INDEX "dorm_buildings_zone_status_idx" ON "dorm_buildings" USING btree ("zone_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "dorm_zones_single_active_unique" ON "dorm_zones" USING btree ("status") WHERE "dorm_zones"."status" = 'active';--> statement-breakpoint
CREATE INDEX "dorm_zones_campus_idx" ON "dorm_zones" USING btree ("campus_id");--> statement-breakpoint
CREATE INDEX "pickup_points_zone_status_idx" ON "pickup_points" USING btree ("zone_id","status");--> statement-breakpoint
CREATE INDEX "user_addresses_user_status_idx" ON "user_addresses" USING btree ("user_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "user_addresses_single_default_unique" ON "user_addresses" USING btree ("user_id") WHERE "user_addresses"."is_default" = true AND "user_addresses"."status" = 'active';--> statement-breakpoint
CREATE INDEX "admin_credentials_status_idx" ON "admin_credentials" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "user_agreements_user_type_version_unique" ON "user_agreements" USING btree ("user_id","agreement_type","version");--> statement-breakpoint
CREATE INDEX "user_agreements_user_idx" ON "user_agreements" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "user_roles_user_role_unique" ON "user_roles" USING btree ("user_id","role");--> statement-breakpoint
CREATE INDEX "user_roles_user_status_idx" ON "user_roles" USING btree ("user_id","status");--> statement-breakpoint
CREATE INDEX "user_sessions_user_idx" ON "user_sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "user_sessions_expiry_idx" ON "user_sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "users_status_idx" ON "users" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "wechat_identities_app_openid_unique" ON "wechat_identities" USING btree ("app_id","openid");--> statement-breakpoint
CREATE INDEX "wechat_identities_user_idx" ON "wechat_identities" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "agreement_versions_type_version_unique" ON "agreement_versions" USING btree ("agreement_type","version");--> statement-breakpoint
CREATE UNIQUE INDEX "agreement_versions_single_published_unique" ON "agreement_versions" USING btree ("agreement_type") WHERE "agreement_versions"."status" = 'published';--> statement-breakpoint
CREATE INDEX "audit_logs_actor_idx" ON "audit_logs" USING btree ("actor_id","created_at");--> statement-breakpoint
CREATE INDEX "audit_logs_resource_idx" ON "audit_logs" USING btree ("resource_type","resource_id");--> statement-breakpoint
CREATE INDEX "audit_logs_created_idx" ON "audit_logs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "files_owner_purpose_idx" ON "files" USING btree ("owner_id","purpose");--> statement-breakpoint
CREATE INDEX "files_status_idx" ON "files" USING btree ("status");--> statement-breakpoint
CREATE INDEX "notification_templates_channel_idx" ON "notification_templates" USING btree ("channel");
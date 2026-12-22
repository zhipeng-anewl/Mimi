CREATE TABLE "merchant_staff" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"merchant_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" varchar(20) NOT NULL,
	"status" varchar(20) DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "merchant_staff_role_check" CHECK ("merchant_staff"."role" in ('owner', 'operator')),
	CONSTRAINT "merchant_staff_status_check" CHECK ("merchant_staff"."status" in ('pending', 'active', 'suspended'))
);
--> statement-breakpoint
CREATE TABLE "merchants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"zone_id" uuid NOT NULL,
	"name" varchar(120) NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"logo_file_id" uuid,
	"pickup_point_id" uuid,
	"status" varchar(20) DEFAULT 'pending' NOT NULL,
	"accepting_orders" boolean DEFAULT false NOT NULL,
	"prep_minutes" integer DEFAULT 15 NOT NULL,
	"min_order_cents" bigint DEFAULT 0 NOT NULL,
	"pack_fee_cents" bigint DEFAULT 0 NOT NULL,
	"supports_self_delivery" boolean DEFAULT false NOT NULL,
	"supports_platform_delivery" boolean DEFAULT true NOT NULL,
	"commission_rate_bps" integer,
	"contact_phone_ciphertext" text NOT NULL,
	"contact_phone_iv" text NOT NULL,
	"pii_key_version" integer DEFAULT 1 NOT NULL,
	"contact_phone_last4" char(4) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "merchants_status_check" CHECK ("merchants"."status" in ('pending', 'active', 'suspended', 'closed', 'rejected')),
	CONSTRAINT "merchants_prep_minutes_check" CHECK ("merchants"."prep_minutes" >= 0),
	CONSTRAINT "merchants_min_order_check" CHECK ("merchants"."min_order_cents" >= 0 AND "merchants"."pack_fee_cents" >= 0),
	CONSTRAINT "merchants_commission_check" CHECK ("merchants"."commission_rate_bps" IS NULL OR ("merchants"."commission_rate_bps" >= 0 AND "merchants"."commission_rate_bps" <= 10000))
);
--> statement-breakpoint
CREATE TABLE "product_skus" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"product_id" uuid NOT NULL,
	"name" varchar(80) DEFAULT '默认' NOT NULL,
	"price_cents" bigint NOT NULL,
	"stock_quantity" integer DEFAULT 0 NOT NULL,
	"reserved_quantity" integer DEFAULT 0 NOT NULL,
	"unlimited_stock" boolean DEFAULT false NOT NULL,
	"status" varchar(20) DEFAULT 'active' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "product_skus_status_check" CHECK ("product_skus"."status" in ('active', 'sold_out', 'hidden')),
	CONSTRAINT "product_skus_price_check" CHECK ("product_skus"."price_cents" >= 0),
	CONSTRAINT "product_skus_stock_check" CHECK ("product_skus"."stock_quantity" >= 0 AND "product_skus"."reserved_quantity" >= 0 AND "product_skus"."stock_quantity" >= "product_skus"."reserved_quantity")
);
--> statement-breakpoint
CREATE TABLE "products" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"merchant_id" uuid NOT NULL,
	"name" varchar(120) NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"image_file_id" uuid,
	"status" varchar(20) DEFAULT 'draft' NOT NULL,
	"display_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "products_status_check" CHECK ("products"."status" in ('draft', 'active', 'hidden'))
);
--> statement-breakpoint
ALTER TABLE "merchant_staff" ADD CONSTRAINT "merchant_staff_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merchant_staff" ADD CONSTRAINT "merchant_staff_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merchants" ADD CONSTRAINT "merchants_zone_id_dorm_zones_id_fk" FOREIGN KEY ("zone_id") REFERENCES "public"."dorm_zones"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merchants" ADD CONSTRAINT "merchants_logo_file_id_files_id_fk" FOREIGN KEY ("logo_file_id") REFERENCES "public"."files"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merchants" ADD CONSTRAINT "merchants_pickup_point_id_pickup_points_id_fk" FOREIGN KEY ("pickup_point_id") REFERENCES "public"."pickup_points"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_skus" ADD CONSTRAINT "product_skus_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_image_file_id_files_id_fk" FOREIGN KEY ("image_file_id") REFERENCES "public"."files"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "merchant_staff_merchant_user_unique" ON "merchant_staff" USING btree ("merchant_id","user_id");--> statement-breakpoint
CREATE INDEX "merchant_staff_user_status_idx" ON "merchant_staff" USING btree ("user_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "merchants_zone_name_unique" ON "merchants" USING btree ("zone_id","name");--> statement-breakpoint
CREATE INDEX "merchants_zone_status_idx" ON "merchants" USING btree ("zone_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "product_skus_product_name_unique" ON "product_skus" USING btree ("product_id","name");--> statement-breakpoint
CREATE INDEX "product_skus_product_status_idx" ON "product_skus" USING btree ("product_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "products_merchant_name_unique" ON "products" USING btree ("merchant_id","name");--> statement-breakpoint
CREATE INDEX "products_merchant_status_order_idx" ON "products" USING btree ("merchant_id","status","display_order");
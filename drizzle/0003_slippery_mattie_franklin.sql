CREATE TABLE "inventory_reservations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"sku_id" uuid NOT NULL,
	"quantity" integer NOT NULL,
	"status" varchar(20) DEFAULT 'reserved' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "inventory_reservations_status_check" CHECK ("inventory_reservations"."status" in ('reserved', 'consumed', 'released', 'restored')),
	CONSTRAINT "inventory_reservations_quantity_check" CHECK ("inventory_reservations"."quantity" > 0)
);
--> statement-breakpoint
CREATE TABLE "order_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"product_id" uuid,
	"sku_id" uuid,
	"product_name_snapshot" varchar(120) NOT NULL,
	"sku_name_snapshot" varchar(80) NOT NULL,
	"unit_price_cents" bigint NOT NULL,
	"quantity" integer NOT NULL,
	"line_total_cents" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "order_items_quantity_check" CHECK ("order_items"."quantity" > 0),
	CONSTRAINT "order_items_amount_check" CHECK ("order_items"."unit_price_cents" >= 0 AND "order_items"."line_total_cents" >= 0)
);
--> statement-breakpoint
CREATE TABLE "order_status_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"from_status" varchar(24),
	"to_status" varchar(24) NOT NULL,
	"actor_type" varchar(20) NOT NULL,
	"actor_id" uuid,
	"reason_code" varchar(40),
	"reason_text" text,
	"metadata" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "order_status_events_from_check" CHECK ("order_status_events"."from_status" IS NULL OR "order_status_events"."from_status" IN ('pending_payment','pending_acceptance','preparing','ready','delivering','completed','cancelled')),
	CONSTRAINT "order_status_events_to_check" CHECK ("order_status_events"."to_status" IN ('pending_payment','pending_acceptance','preparing','ready','delivering','completed','cancelled')),
	CONSTRAINT "order_status_events_actor_check" CHECK ("order_status_events"."actor_type" in ('customer', 'merchant', 'courier', 'admin', 'system', 'payment_provider'))
);
--> statement-breakpoint
CREATE TABLE "orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_no" varchar(32) NOT NULL,
	"client_request_id" varchar(64),
	"customer_id" uuid NOT NULL,
	"merchant_id" uuid NOT NULL,
	"status" varchar(24) DEFAULT 'pending_payment' NOT NULL,
	"payment_status" varchar(24) DEFAULT 'unpaid' NOT NULL,
	"delivery_method" varchar(20) NOT NULL,
	"delivery_provider" varchar(20) NOT NULL,
	"subtotal_cents" bigint NOT NULL,
	"pack_fee_cents" bigint DEFAULT 0 NOT NULL,
	"delivery_fee_cents" bigint DEFAULT 0 NOT NULL,
	"discount_cents" bigint DEFAULT 0 NOT NULL,
	"total_cents" bigint NOT NULL,
	"refunded_cents" bigint DEFAULT 0 NOT NULL,
	"address_snapshot" jsonb NOT NULL,
	"merchant_snapshot" jsonb NOT NULL,
	"contact_snapshot_ciphertext" text NOT NULL,
	"contact_snapshot_iv" text NOT NULL,
	"contact_snapshot_key_version" integer DEFAULT 1 NOT NULL,
	"remark" varchar(200) DEFAULT '' NOT NULL,
	"eta_min_at" timestamp with time zone,
	"eta_max_at" timestamp with time zone,
	"payment_expires_at" timestamp with time zone NOT NULL,
	"accepted_at" timestamp with time zone,
	"ready_at" timestamp with time zone,
	"delivering_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "orders_order_no_unique" UNIQUE("order_no"),
	CONSTRAINT "orders_status_check" CHECK ("orders"."status" in ('pending_payment', 'pending_acceptance', 'preparing', 'ready', 'delivering', 'completed', 'cancelled')),
	CONSTRAINT "orders_payment_status_check" CHECK ("orders"."payment_status" in ('unpaid', 'pending', 'paid', 'refunding', 'refunded', 'failed')),
	CONSTRAINT "orders_delivery_method_check" CHECK ("orders"."delivery_method" in ('downstairs', 'door')),
	CONSTRAINT "orders_delivery_provider_check" CHECK ("orders"."delivery_provider" in ('platform', 'merchant_self')),
	CONSTRAINT "orders_amount_check" CHECK ("orders"."subtotal_cents" >= 0 AND "orders"."pack_fee_cents" >= 0 AND "orders"."delivery_fee_cents" >= 0 AND "orders"."discount_cents" >= 0 AND "orders"."total_cents" = "orders"."subtotal_cents" + "orders"."pack_fee_cents" + "orders"."delivery_fee_cents" - "orders"."discount_cents" AND "orders"."refunded_cents" >= 0)
);
--> statement-breakpoint
ALTER TABLE "inventory_reservations" ADD CONSTRAINT "inventory_reservations_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_reservations" ADD CONSTRAINT "inventory_reservations_sku_id_product_skus_id_fk" FOREIGN KEY ("sku_id") REFERENCES "public"."product_skus"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_sku_id_product_skus_id_fk" FOREIGN KEY ("sku_id") REFERENCES "public"."product_skus"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_status_events" ADD CONSTRAINT "order_status_events_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_customer_id_users_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_merchant_id_merchants_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "inventory_reservations_order_sku_unique" ON "inventory_reservations" USING btree ("order_id","sku_id");--> statement-breakpoint
CREATE INDEX "inventory_reservations_status_expiry_idx" ON "inventory_reservations" USING btree ("status","expires_at");--> statement-breakpoint
CREATE INDEX "inventory_reservations_sku_idx" ON "inventory_reservations" USING btree ("sku_id");--> statement-breakpoint
CREATE INDEX "order_items_order_idx" ON "order_items" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "order_status_events_order_idx" ON "order_status_events" USING btree ("order_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "orders_customer_request_unique" ON "orders" USING btree ("customer_id","client_request_id") WHERE "orders"."client_request_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "orders_customer_created_idx" ON "orders" USING btree ("customer_id","created_at");--> statement-breakpoint
CREATE INDEX "orders_merchant_status_created_idx" ON "orders" USING btree ("merchant_id","status","created_at");--> statement-breakpoint
CREATE INDEX "orders_status_created_idx" ON "orders" USING btree ("status","created_at");
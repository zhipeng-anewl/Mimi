CREATE TABLE "payment_exceptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"payment_transaction_id" uuid,
	"type" varchar(32) NOT NULL,
	"status" varchar(20) DEFAULT 'open' NOT NULL,
	"detail" jsonb NOT NULL,
	"auto_refund_id" uuid,
	"resolved_by" uuid,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_exceptions_type_check" CHECK ("payment_exceptions"."type" in ('late_payment', 'duplicate_payment', 'amount_mismatch', 'callback_missing', 'refund_mismatch')),
	CONSTRAINT "payment_exceptions_status_check" CHECK ("payment_exceptions"."status" in ('open', 'auto_refunding', 'resolved', 'ignored'))
);
--> statement-breakpoint
CREATE TABLE "payment_transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"provider" varchar(20) DEFAULT 'wechat_pay' NOT NULL,
	"attempt_no" integer DEFAULT 1 NOT NULL,
	"sp_mch_id" varchar(32) NOT NULL,
	"sub_mch_id" varchar(32) NOT NULL,
	"app_id" varchar(64) NOT NULL,
	"out_trade_no" varchar(32) NOT NULL,
	"provider_transaction_id" varchar(64),
	"amount_cents" bigint NOT NULL,
	"currency" varchar(3) DEFAULT 'CNY' NOT NULL,
	"trade_type" varchar(20) DEFAULT 'JSAPI' NOT NULL,
	"payer_openid" varchar(128) NOT NULL,
	"status" varchar(24) DEFAULT 'created' NOT NULL,
	"prepay_id" varchar(128),
	"prepay_expires_at" timestamp with time zone,
	"paid_at" timestamp with time zone,
	"callback_received_at" timestamp with time zone,
	"provider_status" varchar(40),
	"last_queried_at" timestamp with time zone,
	"raw_payload_hash" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_transactions_out_trade_no_unique" UNIQUE("out_trade_no"),
	CONSTRAINT "payment_transactions_provider_transaction_id_unique" UNIQUE("provider_transaction_id"),
	CONSTRAINT "payment_transactions_status_check" CHECK ("payment_transactions"."status" in ('created', 'pending', 'paid', 'closed', 'failed')),
	CONSTRAINT "payment_transactions_amount_check" CHECK ("payment_transactions"."amount_cents" > 0 AND "payment_transactions"."attempt_no" > 0)
);
--> statement-breakpoint
CREATE TABLE "refund_transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"payment_transaction_id" uuid NOT NULL,
	"out_refund_no" varchar(40) NOT NULL,
	"provider_refund_id" varchar(64),
	"amount_cents" bigint NOT NULL,
	"currency" varchar(3) DEFAULT 'CNY' NOT NULL,
	"reason_code" varchar(40) NOT NULL,
	"reason_text" text,
	"status" varchar(24) DEFAULT 'created' NOT NULL,
	"provider_status" varchar(40),
	"failure_code" varchar(60),
	"failure_reason" text,
	"actor_type" varchar(20) NOT NULL,
	"requested_by_id" uuid,
	"callback_received_at" timestamp with time zone,
	"succeeded_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "refund_transactions_out_refund_no_unique" UNIQUE("out_refund_no"),
	CONSTRAINT "refund_transactions_status_check" CHECK ("refund_transactions"."status" in ('created', 'processing', 'succeeded', 'failed', 'closed')),
	CONSTRAINT "refund_transactions_amount_check" CHECK ("refund_transactions"."amount_cents" > 0)
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"role" varchar(20) NOT NULL,
	"template_key" varchar(80) NOT NULL,
	"template_version" integer DEFAULT 1 NOT NULL,
	"channel" varchar(30) DEFAULT 'in_app' NOT NULL,
	"dedupe_key" varchar(160) NOT NULL,
	"payload" jsonb NOT NULL,
	"status" varchar(20) DEFAULT 'pending' NOT NULL,
	"provider_message_id" varchar(128),
	"attempt_count" integer DEFAULT 0 NOT NULL,
	"last_error_code" varchar(60),
	"next_retry_at" timestamp with time zone,
	"sent_at" timestamp with time zone,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notifications_channel_check" CHECK ("notifications"."channel" in ('in_app', 'wechat_subscribe')),
	CONSTRAINT "notifications_status_check" CHECK ("notifications"."status" in ('pending', 'sent', 'failed', 'cancelled'))
);
--> statement-breakpoint
ALTER TABLE "merchants" ADD COLUMN "wechat_sub_mch_id" varchar(32);--> statement-breakpoint
ALTER TABLE "merchants" ADD COLUMN "wechat_sub_mch_status" varchar(20) DEFAULT 'pending' NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "accept_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "payment_exceptions" ADD CONSTRAINT "payment_exceptions_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_exceptions" ADD CONSTRAINT "payment_exceptions_payment_transaction_id_payment_transactions_id_fk" FOREIGN KEY ("payment_transaction_id") REFERENCES "public"."payment_transactions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_exceptions" ADD CONSTRAINT "payment_exceptions_auto_refund_id_refund_transactions_id_fk" FOREIGN KEY ("auto_refund_id") REFERENCES "public"."refund_transactions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_exceptions" ADD CONSTRAINT "payment_exceptions_resolved_by_users_id_fk" FOREIGN KEY ("resolved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_transactions_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refund_transactions" ADD CONSTRAINT "refund_transactions_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refund_transactions" ADD CONSTRAINT "refund_transactions_payment_transaction_id_payment_transactions_id_fk" FOREIGN KEY ("payment_transaction_id") REFERENCES "public"."payment_transactions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "payment_exceptions_order_idx" ON "payment_exceptions" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "payment_exceptions_status_created_idx" ON "payment_exceptions" USING btree ("status","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "payment_transactions_order_attempt_unique" ON "payment_transactions" USING btree ("order_id","attempt_no");--> statement-breakpoint
CREATE UNIQUE INDEX "payment_transactions_single_active_unique" ON "payment_transactions" USING btree ("order_id") WHERE "payment_transactions"."status" IN ('created', 'pending', 'paid');--> statement-breakpoint
CREATE INDEX "payment_transactions_order_status_idx" ON "payment_transactions" USING btree ("order_id","status");--> statement-breakpoint
CREATE INDEX "payment_transactions_status_created_idx" ON "payment_transactions" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "refund_transactions_order_idx" ON "refund_transactions" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "refund_transactions_payment_status_idx" ON "refund_transactions" USING btree ("payment_transaction_id","status");--> statement-breakpoint
CREATE INDEX "refund_transactions_status_created_idx" ON "refund_transactions" USING btree ("status","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "notifications_user_dedupe_unique" ON "notifications" USING btree ("user_id","dedupe_key");--> statement-breakpoint
CREATE INDEX "notifications_user_created_idx" ON "notifications" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "notifications_status_retry_idx" ON "notifications" USING btree ("status","next_retry_at");--> statement-breakpoint
ALTER TABLE "merchants" ADD CONSTRAINT "merchants_sub_mch_status_check" CHECK ("merchants"."wechat_sub_mch_status" in ('pending', 'active', 'rejected', 'disabled'));
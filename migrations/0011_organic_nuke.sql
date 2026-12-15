CREATE TABLE "telegram_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"telegram_user_id" text,
	"telegram_chat_id" text,
	"user_id" varchar(36),
	"message_type" text NOT NULL,
	"message_text" text NOT NULL,
	"status" text NOT NULL,
	"message_id" text,
	"error_message" text,
	"retry_count" integer DEFAULT 0,
	"sent_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "telegram_notification_settings" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" varchar(36) NOT NULL,
	"bug_assigned" integer DEFAULT 1,
	"bug_status_changed" integer DEFAULT 1,
	"bug_commented" integer DEFAULT 1,
	"bug_created" integer DEFAULT 0,
	"bug_updated" integer DEFAULT 0,
	"telegram_enabled" integer DEFAULT 1,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "telegram_provider_settings" (
	"id" serial PRIMARY KEY NOT NULL,
	"bot_token" text,
	"bot_username" text,
	"webhook_url" text,
	"is_active" integer DEFAULT 1,
	"max_retries" integer DEFAULT 3,
	"retry_delay_seconds" integer DEFAULT 30,
	"rate_limit_per_minute" integer DEFAULT 30,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"updated_by" varchar(36)
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "telegram_username" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "telegram_user_id" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "telegram_chat_id" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "telegram_notifications_enabled" integer DEFAULT 1;--> statement-breakpoint
ALTER TABLE "telegram_logs" ADD CONSTRAINT "telegram_logs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "telegram_notification_settings" ADD CONSTRAINT "telegram_notification_settings_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "telegram_provider_settings" ADD CONSTRAINT "telegram_provider_settings_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_telegram_logs_user_id" ON "telegram_logs" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_telegram_logs_status" ON "telegram_logs" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_telegram_logs_message_type" ON "telegram_logs" USING btree ("message_type");--> statement-breakpoint
CREATE INDEX "idx_telegram_logs_sent_at" ON "telegram_logs" USING btree ("sent_at");--> statement-breakpoint
CREATE INDEX "idx_telegram_logs_telegram_user_id" ON "telegram_logs" USING btree ("telegram_user_id");--> statement-breakpoint
CREATE INDEX "idx_telegram_notification_settings_user_id" ON "telegram_notification_settings" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_telegram_notification_settings_user_id_unique" ON "telegram_notification_settings" USING btree ("user_id");
ALTER TABLE "telegram_notification_settings" DROP CONSTRAINT "telegram_notification_settings_user_id_unique";--> statement-breakpoint
ALTER TABLE "bugs" ADD COLUMN "service_type" text;--> statement-breakpoint
CREATE UNIQUE INDEX "idx_telegram_notification_settings_user_id_unique" ON "telegram_notification_settings" USING btree ("user_id");
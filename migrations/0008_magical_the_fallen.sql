CREATE TABLE "notification_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"notification_id" varchar(36),
	"event_type" varchar(50) NOT NULL,
	"status" varchar(20) NOT NULL,
	"message" text,
	"details" jsonb,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "notification_logs" ADD CONSTRAINT "notification_logs_notification_id_notifications_id_fk" FOREIGN KEY ("notification_id") REFERENCES "public"."notifications"("id") ON DELETE cascade ON UPDATE no action;
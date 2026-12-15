CREATE TYPE "public"."environment" AS ENUM('staging', 'uat', 'production');--> statement-breakpoint
CREATE TYPE "public"."notification_type" AS ENUM('bug_created', 'bug_assigned', 'bug_status_changed', 'bug_commented', 'bug_updated');--> statement-breakpoint
CREATE TYPE "public"."service" AS ENUM('web-app', 'mobile-app', 'admin-panel', 'integration', 'portal');--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" varchar(36) PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" varchar(36) NOT NULL,
	"bug_id" varchar(36),
	"type" "notification_type" NOT NULL,
	"title" text NOT NULL,
	"message" text NOT NULL,
	"is_read" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "bugs" ALTER COLUMN "severity" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "bugs" ALTER COLUMN "severity" SET DEFAULT 'minor'::text;--> statement-breakpoint
DROP TYPE "public"."severity";--> statement-breakpoint
CREATE TYPE "public"."severity" AS ENUM('critical', 'major', 'minor', 'trivial');--> statement-breakpoint
ALTER TABLE "bugs" ALTER COLUMN "severity" SET DEFAULT 'minor'::"public"."severity";--> statement-breakpoint
ALTER TABLE "bugs" ALTER COLUMN "severity" SET DATA TYPE "public"."severity" USING "severity"::"public"."severity";--> statement-breakpoint
ALTER TABLE "bugs" ALTER COLUMN "environment" SET DEFAULT 'staging'::"public"."environment";--> statement-breakpoint
ALTER TABLE "bugs" ALTER COLUMN "environment" SET DATA TYPE "public"."environment" USING "environment"::"public"."environment";--> statement-breakpoint
ALTER TABLE "bugs" ALTER COLUMN "environment" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "bugs" ADD COLUMN "project_name" text NOT NULL;--> statement-breakpoint
ALTER TABLE "bugs" ADD COLUMN "service" "service" NOT NULL;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_bug_id_bugs_id_fk" FOREIGN KEY ("bug_id") REFERENCES "public"."bugs"("id") ON DELETE cascade ON UPDATE no action;
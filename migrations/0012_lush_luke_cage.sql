CREATE TABLE "email_provider_settings" (
	"id" serial PRIMARY KEY NOT NULL,
	"provider" varchar(20) DEFAULT 'smtp',
	"smtp_host" varchar(255),
	"smtp_port" integer DEFAULT 587,
	"smtp_secure" integer DEFAULT 0,
	"smtp_user" varchar(255),
	"smtp_pass" varchar(255),
	"api_key" text,
	"mailersend_base_url" varchar(255) DEFAULT 'https://api.mailersend.com/v1',
	"mailersend_from_email" varchar(255),
	"mailersend_from_name" varchar(255) DEFAULT 'TrackWise',
	"mailersend_template_bug_assigned" varchar(255),
	"mailersend_template_bug_status_changed" varchar(255),
	"mailersend_template_bug_commented" varchar(255),
	"mailersend_template_bug_created" varchar(255),
	"mailersend_template_bug_updated" varchar(255),
	"mailersend_template_test_email" varchar(255),
	"from_email" varchar(255),
	"from_name" varchar(255),
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"updated_by" varchar(36)
);
--> statement-breakpoint
CREATE TABLE "email_templates" (
	"id" serial PRIMARY KEY NOT NULL,
	"unified_subject" text DEFAULT 'TrackWISE — Bug Notification: {bug_title}',
	"unified_body" text,
	"unified_text" text,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"updated_by" varchar(36)
);
--> statement-breakpoint
ALTER TABLE "email_provider_settings" ADD CONSTRAINT "email_provider_settings_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_templates" ADD CONSTRAINT "email_templates_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
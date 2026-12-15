CREATE TYPE "public"."parameter_type" AS ENUM('select', 'text', 'textarea', 'multiselect');--> statement-breakpoint
CREATE TABLE "bug_parameters" (
	"id" varchar(36) PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"field" text NOT NULL,
	"field_label" text NOT NULL,
	"type" "parameter_type" DEFAULT 'text' NOT NULL,
	"options" text[],
	"required" integer DEFAULT 0 NOT NULL,
	"placeholder" text,
	"help_text" text,
	"order" integer DEFAULT 100 NOT NULL,
	"is_active" integer DEFAULT 1 NOT NULL,
	"is_system_field" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "bug_parameters_field_unique" UNIQUE("field")
);
--> statement-breakpoint
ALTER TABLE "bugs" ALTER COLUMN "service" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "bugs" DROP COLUMN "server";--> statement-breakpoint
DROP TYPE "public"."server";
CREATE TYPE "public"."server" AS ENUM('dev', 'staging', 'uat', 'production', 'sandbox');--> statement-breakpoint
CREATE TABLE "permissions" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "permissions_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"permission_id" varchar(100) NOT NULL,
	"name" varchar(200) NOT NULL,
	"description" text,
	"category" varchar(50) NOT NULL,
	"is_system" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "permissions_permission_id_unique" UNIQUE("permission_id")
);
--> statement-breakpoint
ALTER TABLE "bugs" ADD COLUMN "server" "server" DEFAULT 'dev' NOT NULL;--> statement-breakpoint
ALTER TABLE "roles" ADD COLUMN "color" varchar(20);--> statement-breakpoint
ALTER TABLE "roles" ADD COLUMN "icon" varchar(100);--> statement-breakpoint
ALTER TABLE "roles" ADD COLUMN "sort_order" integer DEFAULT 0;
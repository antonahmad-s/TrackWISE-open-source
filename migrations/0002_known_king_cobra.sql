CREATE TYPE "public"."incident_status" AS ENUM('open', 'investigating', 'resolved', 'closed');--> statement-breakpoint
CREATE TYPE "public"."incident_type" AS ENUM('unauthorized_access', 'data_breach', 'malware', 'ddos', 'sql_injection', 'xss', 'csrf', 'brute_force', 'other');--> statement-breakpoint
CREATE TYPE "public"."vulnerability_severity" AS ENUM('critical', 'high', 'medium', 'low', 'info');--> statement-breakpoint
CREATE TYPE "public"."vulnerability_status" AS ENUM('open', 'acknowledged', 'in_progress', 'fixed', 'wont_fix', 'false_positive');--> statement-breakpoint
CREATE TABLE "security_incidents" (
	"id" text PRIMARY KEY NOT NULL,
	"type" "incident_type" NOT NULL,
	"severity" "vulnerability_severity" NOT NULL,
	"status" "incident_status" DEFAULT 'open' NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"affected_component" text,
	"detected_by" text NOT NULL,
	"detected_at" timestamp DEFAULT now() NOT NULL,
	"acknowledged_by" text,
	"acknowledged_at" timestamp,
	"resolved_by" text,
	"resolved_at" timestamp,
	"resolution" text,
	"impact" text,
	"metadata" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "vulnerabilities" (
	"id" text PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"severity" "vulnerability_severity" NOT NULL,
	"status" "vulnerability_status" DEFAULT 'open' NOT NULL,
	"cve_id" text,
	"cwe_id" text,
	"cvss_score" text,
	"affected_package" text,
	"affected_version" text,
	"fix_version" text,
	"source" text NOT NULL,
	"discovered_at" timestamp DEFAULT now() NOT NULL,
	"acknowledged_by" text,
	"acknowledged_at" timestamp,
	"fixed_by" text,
	"fixed_at" timestamp,
	"fix_notes" text,
	"metadata" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "profile_picture" text;
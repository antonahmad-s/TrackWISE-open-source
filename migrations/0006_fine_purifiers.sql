-- Add 'number' value to parameter_type enum if not exists
DO $$ BEGIN
    ALTER TYPE "public"."parameter_type" ADD VALUE IF NOT EXISTS 'number';
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
ALTER TABLE "bug_parameters" ADD COLUMN IF NOT EXISTS "min_value" integer;--> statement-breakpoint
ALTER TABLE "bug_parameters" ADD COLUMN IF NOT EXISTS "max_value" integer;--> statement-breakpoint
ALTER TABLE "bugs" ADD COLUMN IF NOT EXISTS "custom_fields" text;
-- Migration: Change environment column from enum to text to allow custom values
-- This allows users to enter custom environment names like "TO" instead of being restricted to enum values

-- First, drop the enum constraint by changing to text
ALTER TABLE "bugs" ALTER COLUMN "environment" SET DATA TYPE text USING "environment"::text;

-- Drop the enum type since it's no longer needed
DROP TYPE IF EXISTS "public"."environment";

-- Update the default value to a text value
ALTER TABLE "bugs" ALTER COLUMN "environment" SET DEFAULT 'staging';
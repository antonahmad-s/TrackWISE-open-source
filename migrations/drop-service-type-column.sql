-- ============================================
-- DROP SERVICE_TYPE COLUMN
-- ============================================
-- This migration drops the service_type column after data has been migrated to custom_fields
-- Run this AFTER the fix-service-type-duplication.sql migration

-- Drop the service_type column
ALTER TABLE public.bugs DROP COLUMN IF EXISTS service_type;

-- ============================================
-- VERIFICATION
-- ============================================
-- Check that column has been dropped
SELECT
  'Verification: service_type column exists' as check_type,
  CASE
    WHEN EXISTS (
      SELECT 1
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'bugs'
        AND column_name = 'service_type'
    ) THEN 'YES - Column still exists'
    ELSE 'NO - Column successfully dropped'
  END as result;
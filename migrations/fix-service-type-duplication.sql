-- ============================================
-- FIX SERVICE TYPE DUPLICATION ISSUE - CUSTOM FIELD ONLY
-- ============================================
-- Problem: serviceType stored in both service_type column and custom_fields JSON
-- Solution: Consolidate to custom_fields only, drop service_type column
-- Note: serviceType remains a parameter, service_type column is removed

-- STEP 1: Move all service_type data to custom_fields
UPDATE public.bugs
SET custom_fields = COALESCE(
  CASE
    WHEN custom_fields IS NOT NULL AND custom_fields != ''
    THEN custom_fields::jsonb || jsonb_build_object('serviceType', service_type)
    ELSE jsonb_build_object('serviceType', service_type)
  END,
  '{}'
)
WHERE service_type IS NOT NULL AND service_type != '';

-- STEP 2: Normalize serviceType values in custom_fields to lowercase
UPDATE public.bugs
SET custom_fields = jsonb_set(
  custom_fields::jsonb,
  '{serviceType}',
  to_jsonb(LOWER(custom_fields::jsonb ->> 'serviceType'))
)
WHERE custom_fields IS NOT NULL
  AND custom_fields != ''
  AND custom_fields::jsonb ? 'serviceType'
  AND custom_fields::jsonb ->> 'serviceType' != LOWER(custom_fields::jsonb ->> 'serviceType');

-- STEP 3: Keep serviceType parameter active (don't deactivate)
-- No change needed here, parameter remains active

-- STEP 4: Clean up empty custom_fields (set to NULL if empty object)
UPDATE public.bugs
SET custom_fields = NULL
WHERE custom_fields = '{}' OR custom_fields = '';

-- STEP 5: Drop the service_type column (requires separate migration file)
-- ALTER TABLE public.bugs DROP COLUMN service_type;

-- STEP 6: Verify the fix
-- Check that all serviceType data is now in custom_fields
SELECT
  'Verification: Records with serviceType in custom_fields' as check_type,
  COUNT(*) as count
FROM public.bugs
WHERE custom_fields IS NOT NULL
  AND custom_fields != ''
  AND custom_fields::jsonb ? 'serviceType';

-- Check that service_type column data has been moved (should be empty after migration)
SELECT
  'Verification: Records with service_type still populated (should be 0 after column drop)' as check_type,
  COUNT(*) as count
FROM public.bugs
WHERE service_type IS NOT NULL AND service_type != '';

-- Check serviceType value distribution in custom_fields
SELECT
  'Verification: serviceType distribution in custom_fields' as check_type,
  LOWER(custom_fields::jsonb ->> 'serviceType') as service_type,
  COUNT(*) as count
FROM public.bugs
WHERE custom_fields IS NOT NULL
  AND custom_fields != ''
  AND custom_fields::jsonb ? 'serviceType'
GROUP BY LOWER(custom_fields::jsonb ->> 'serviceType')
ORDER BY count DESC;

-- Check that serviceType parameter is active
SELECT
  'Verification: serviceType parameter status' as check_type,
  field, is_active
FROM public.bug_parameters
WHERE field = 'serviceType';

-- ============================================
-- EXPLANATION
-- ============================================
-- Before: bugs.service_type = "Xpress", bugs.custom_fields = '{"serviceType":"Xpress", ...}'
-- After:  bugs.custom_fields = '{"serviceType":"xpress", ...}'
--         service_type column will be dropped in separate migration
--         bug_parameters.serviceType.is_active remains 1 (active)
--
-- This ensures single source of truth for service type data as a parameter in custom_fields only.
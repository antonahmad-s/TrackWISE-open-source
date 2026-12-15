-- ============================================
-- FIX SERVICETYPE SYSTEM FIELD STATUS
-- ============================================
-- Problem: serviceType is marked as system field (is_system_field=1) but should be custom field
-- Solution: Change serviceType to is_system_field=0 so it appears as custom parameter

-- Update serviceType to be a custom field instead of system field
UPDATE public.bug_parameters
SET is_system_field = 0,
    updated_at = NOW()
WHERE field = 'serviceType';

-- ============================================
-- VERIFICATION
-- ============================================

-- Verify serviceType is now a custom field
SELECT
  'Verification: serviceType field status' as check_type,
  field,
  field_label,
  is_system_field,
  required,
  is_active
FROM public.bug_parameters
WHERE field = 'serviceType';

-- Show all custom fields (should now include serviceType)
SELECT
  'Verification: All custom fields' as check_type,
  field,
  field_label,
  is_system_field,
  required,
  "order",
  is_active
FROM public.bug_parameters
WHERE is_system_field = 0 AND is_active = 1
ORDER BY "order";
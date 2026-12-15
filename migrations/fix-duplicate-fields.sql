-- ============================================
-- FIX DUPLICATE FIELDS IN CREATE BUG FORM
-- ============================================
-- Problem: projectName, service, browser appearing twice
-- Cause: Hardcoded fields + custom parameters with is_system_field=0
-- Solution: Add missing 'service' field and set is_system_field=1 for all hardcoded fields

-- 1. Add 'service' parameter (required field, system field)
INSERT INTO public.bug_parameters (
  field,
  field_label,
  type,
  options,
  required,
  "order",
  is_active,
  is_system_field,
  placeholder,
  help_text,
  created_at,
  updated_at
) VALUES (
  'service',
  'Service',
  'select',
  ARRAY['web', 'mobile', 'api', 'backend', 'frontend'],
  1,
  0,
  1,
  1,
  'Select service',
  'Choose the service/component where the bug was found',
  NOW(),
  NOW()
)
ON CONFLICT (field) DO UPDATE SET
  is_system_field = 1,
  required = 1,
  "order" = 0,
  is_active = 1,
  updated_at = NOW();

-- 2. Update 'projectName' to be a system field
UPDATE public.bug_parameters
SET is_system_field = 1,
    updated_at = NOW()
WHERE field = 'projectName';

-- 3. Verify all hardcoded fields are marked as system fields
UPDATE public.bug_parameters
SET is_system_field = 1,
    updated_at = NOW()
WHERE field IN ('browser', 'serviceType', 'environment', 'version')
  AND is_system_field = 0;

-- ============================================
-- VERIFICATION
-- ============================================

-- Show all system fields (should include: service, projectName, browser, serviceType, environment, version)
SELECT field, field_label, is_system_field, required, "order", is_active
FROM public.bug_parameters
WHERE is_system_field = 1
ORDER BY "order";

-- Show custom (non-system) fields
SELECT field, field_label, is_system_field, required, "order", is_active
FROM public.bug_parameters
WHERE is_system_field = 0
ORDER BY "order";

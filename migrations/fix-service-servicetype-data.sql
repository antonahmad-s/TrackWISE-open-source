-- ============================================
-- FIX SERVICE AND SERVICE TYPE DATA ISSUE
-- ============================================
-- Problem 1: Column "service" contains serviceType data (XPRESS, etc)
-- Problem 2: Missing proper service column with service data
-- Solution: Swap data - move current "service" to "serviceType", clear "service"

-- STEP 1: Verify current data structure
SELECT 
  'Before fix' as stage,
  id,
  bug_number,
  service as current_service_column,
  service_type as current_servicetype_column
FROM public.bugs
LIMIT 10;

-- STEP 2: Backup current service column to serviceType (since it contains serviceType data)
-- Only update if serviceType is NULL and service has data
UPDATE public.bugs
SET service_type = service
WHERE service_type IS NULL 
  AND service IS NOT NULL;

-- STEP 3: Clear service column (will be filled from proper source later)
-- For now, set to NULL so it doesn't show wrong data
UPDATE public.bugs
SET service = NULL;

-- STEP 4: Verify the fix
SELECT 
  'After fix' as stage,
  id,
  bug_number,
  service as service_column_now_empty,
  service_type as servicetype_column_now_has_data
FROM public.bugs
LIMIT 10;

-- ============================================
-- EXPLANATION
-- ============================================
-- Before: bugs.service = "XPRESS" (WRONG! This is serviceType data)
-- After:  bugs.service = NULL (correct - will be set when users update)
--         bugs.service_type = "XPRESS" (correct!)
--
-- Users will need to edit existing bugs to set proper service value
-- New bugs will have correct data from CreateBug form

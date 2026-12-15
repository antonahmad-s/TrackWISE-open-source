-- Detailed verification of bug_parameters table
-- Run this to see exactly what's in the table

-- Show all parameters with full details
SELECT
  id,
  field,
  field_label,
  type,
  required,
  "order",
  is_active,
  is_system_field,
  array_length(options, 1) as options_count,
  options
FROM bug_parameters
ORDER BY "order";

-- Count by status
SELECT
  COUNT(*) as total_parameters,
  SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END) as active_parameters,
  SUM(CASE WHEN is_system_field = 1 THEN 1 ELSE 0 END) as system_fields,
  SUM(CASE WHEN required = 1 THEN 1 ELSE 0 END) as required_fields
FROM bug_parameters;

-- Check for duplicates
SELECT
  field,
  COUNT(*) as count
FROM bug_parameters
GROUP BY field
HAVING COUNT(*) > 1
ORDER BY count DESC;

-- Show options for select fields
SELECT
  field,
  field_label,
  options
FROM bug_parameters
WHERE type = 'select'
ORDER BY "order";
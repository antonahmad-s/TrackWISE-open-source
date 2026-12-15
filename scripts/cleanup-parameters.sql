-- Clean up and verify bug_parameters table
-- Run this if you have duplicate or incorrect parameters

-- First, let's see what's currently in the table
SELECT field, COUNT(*) as count
FROM bug_parameters
GROUP BY field
ORDER BY count DESC, field;

-- Remove duplicates, keeping only the first occurrence of each field
DELETE FROM bug_parameters a USING (
  SELECT MIN(id) as id, field
  FROM bug_parameters
  GROUP BY field
  HAVING COUNT(*) > 1
) b
WHERE a.field = b.field
AND a.id > b.id;

-- Verify the cleanup worked
SELECT
  COUNT(*) as total_unique_fields,
  SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END) as active_fields
FROM (
  SELECT DISTINCT field, is_active
  FROM bug_parameters
) unique_fields;

-- Show the final clean list
SELECT
  field,
  field_label,
  type,
  required,
  "order",
  CASE WHEN is_active = 1 THEN 'Active' ELSE 'Inactive' END as status,
  CASE WHEN is_system_field = 1 THEN 'System' ELSE 'Custom' END as field_type
FROM bug_parameters
ORDER BY "order";
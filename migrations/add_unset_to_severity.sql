-- Migration: Add "Unset" option to severity parameter
-- This allows bugs without severity to have a valid value

UPDATE bug_parameters
SET 
  options = array_prepend('Unset', options),
  updated_at = CURRENT_TIMESTAMP
WHERE 
  field = 'severity'
  AND NOT ('Unset' = ANY(options)); -- Only add if not already exists

-- Verify the change
SELECT 
  id,
  field,
  field_label,
  options,
  is_system_field
FROM bug_parameters
WHERE field = 'severity';

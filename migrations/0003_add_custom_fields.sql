-- Add customFields column to bugs table for storing dynamic parameter values
ALTER TABLE bugs ADD COLUMN IF NOT EXISTS custom_fields TEXT DEFAULT '{}'::text;

-- Add comment to describe the column
COMMENT ON COLUMN bugs.custom_fields IS 'JSON string storing custom/dynamic parameter values defined by users';

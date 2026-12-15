-- Phase 7C: Add date and datetime types to parameter_type enum
-- Migration to add new date field types for custom parameters

-- Add 'date' and 'datetime' to the parameter_type enum
-- Note: PostgreSQL doesn't support IF NOT EXISTS for ADD VALUE before version 9.3
-- We'll handle the error in the migration script
ALTER TYPE parameter_type ADD VALUE 'date';
ALTER TYPE parameter_type ADD VALUE 'datetime';

-- Note: The minValue and maxValue columns already exist from Phase 7B
-- They can be reused for date validation:
-- - For date fields: store as Unix timestamp (seconds since epoch)
-- - minValue = minimum allowed date as timestamp
-- - maxValue = maximum allowed date as timestamp
-- - NULL means no restriction

-- Example usage:
-- INSERT INTO bug_parameters (field, field_label, type, minValue, maxValue) 
-- VALUES ('reported_date', 'Reported Date', 'date', 
--         EXTRACT(EPOCH FROM DATE '2024-01-01')::INTEGER,  -- min: 2024-01-01
--         EXTRACT(EPOCH FROM CURRENT_DATE)::INTEGER);      -- max: today

COMMENT ON COLUMN bug_parameters.min_value IS 'For number: minimum value. For date/datetime: Unix timestamp of minimum date.';
COMMENT ON COLUMN bug_parameters.max_value IS 'For number: maximum value. For date/datetime: Unix timestamp of maximum date.';

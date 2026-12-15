-- Migration: Add auto-increment sequence for bug_number
-- Created: 2025-11-10 14:55:00
-- Description: Create sequence for bug_number column to auto-generate sequential numbers

-- Create sequence for bug_number
CREATE SEQUENCE IF NOT EXISTS bugs_bug_number_seq;

-- Set the sequence to start from the current max bug_number + 1
SELECT setval('bugs_bug_number_seq', COALESCE((SELECT MAX(bug_number) FROM bugs), 0) + 1, false);

-- Set default value for bug_number to use the sequence
ALTER TABLE bugs 
ALTER COLUMN bug_number SET DEFAULT nextval('bugs_bug_number_seq');

-- Update any existing NULL bug_numbers (shouldn't happen but just in case)
UPDATE bugs 
SET bug_number = nextval('bugs_bug_number_seq')
WHERE bug_number IS NULL;

COMMENT ON SEQUENCE bugs_bug_number_seq IS 'Auto-increment sequence for bug tracking numbers';

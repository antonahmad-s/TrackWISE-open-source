-- Migration: Convert status column from ENUM to TEXT to support dynamic values
-- Date: 2026-01-26
-- Purpose: Allow status values to be managed through bug_parameters table
-- Applied to production: 2026-01-26

-- Step 1: Alter the column type from enum to text
-- This allows us to use dynamic status values from bug_parameters
ALTER TABLE bugs 
ALTER COLUMN status TYPE TEXT 
USING status::text;

-- Step 2: Map old status values to new status schema
-- new -> Open
-- in_progress -> In Progress
-- testing -> Testing
-- resolved -> Done
-- closed -> Done
UPDATE bugs SET status = 'Open' WHERE status = 'new';
UPDATE bugs SET status = 'In Progress' WHERE status = 'in_progress';
UPDATE bugs SET status = 'Testing' WHERE status = 'testing';
UPDATE bugs SET status = 'Done' WHERE status = 'resolved';
UPDATE bugs SET status = 'Done' WHERE status = 'closed';

-- Step 3: Set default value for new bugs
ALTER TABLE bugs 
ALTER COLUMN status SET DEFAULT 'Open';

-- Step 4: Add check constraint to ensure status is not empty
ALTER TABLE bugs 
ADD CONSTRAINT status_not_empty CHECK (status IS NOT NULL AND length(trim(status)) > 0);

-- Verification: Check status distribution
-- Expected result: Open, In Progress, Testing, Done
SELECT status, COUNT(*) as count 
FROM bugs 
GROUP BY status 
ORDER BY count DESC;

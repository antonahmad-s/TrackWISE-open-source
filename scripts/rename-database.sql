-- Rename database from bugtrackpro to trackwise
-- 
-- IMPORTANT: You must disconnect all active connections first
-- Run this in pgAdmin or psql terminal
--
-- Step 1: Terminate all connections to the database
SELECT pg_terminate_backend(pg_stat_activity.pid)
FROM pg_stat_activity
WHERE pg_stat_activity.datname = 'bugtrackpro'
  AND pid <> pg_backend_pid();

-- Step 2: Rename the database
ALTER DATABASE bugtrackpro RENAME TO trackwise;

-- Step 3: Verify the rename
\l trackwise

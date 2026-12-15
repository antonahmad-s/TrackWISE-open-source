-- Test script to verify bug_parameters table structure
-- Run this in Supabase SQL Editor to check if the table was created correctly

-- Check if table exists
SELECT
  schemaname,
  tablename,
  tableowner
FROM pg_tables
WHERE tablename = 'bug_parameters';

-- Check table structure
SELECT
  column_name,
  data_type,
  is_nullable,
  column_default
FROM information_schema.columns
WHERE table_name = 'bug_parameters'
ORDER BY ordinal_position;

-- Check if RLS is enabled
SELECT
  schemaname,
  tablename,
  rowsecurity
FROM pg_tables
WHERE tablename = 'bug_parameters';

-- Test basic query
SELECT COUNT(*) as total_parameters FROM bug_parameters;
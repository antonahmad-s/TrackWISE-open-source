-- Check if there are bugs in the database
SELECT COUNT(*) as total_bugs FROM bugs;

-- Show first 5 bugs with their key fields
SELECT 
  id,
  title,
  status,
  priority,
  severity,
  environment,
  service,
  "serviceType" as service_type,
  "projectName" as project_name,
  assignee_id,
  reporter_id,
  created_at
FROM bugs
ORDER BY created_at DESC
LIMIT 5;

-- Check if there are any bugs with NULL in critical fields
SELECT 
  COUNT(*) as bugs_with_null_status
FROM bugs
WHERE status IS NULL;

SELECT 
  COUNT(*) as bugs_with_null_priority
FROM bugs
WHERE priority IS NULL;

SELECT 
  COUNT(*) as bugs_with_null_project
FROM bugs
WHERE "projectName" IS NULL;

-- Show sample data for debugging
SELECT 
  status,
  COUNT(*) as count
FROM bugs
GROUP BY status
ORDER BY status;

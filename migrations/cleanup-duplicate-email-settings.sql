-- Cleanup duplicate email_provider_settings rows
-- Keep only the latest row (most recent updated_at)

-- Step 1: Check how many rows exist
SELECT COUNT(*) as total_rows FROM email_provider_settings;

-- Step 2: Show all rows ordered by updated_at
SELECT id, provider, updated_at, created_at 
FROM email_provider_settings 
ORDER BY updated_at DESC NULLS LAST, created_at DESC NULLS LAST;

-- Step 3: Delete all rows except the latest one
-- WARNING: This will delete old data! Make sure you want to keep only the latest settings.
DELETE FROM email_provider_settings 
WHERE id NOT IN (
  SELECT id 
  FROM email_provider_settings 
  ORDER BY updated_at DESC NULLS LAST 
  LIMIT 1
);

-- Step 4: Verify only 1 row remains
SELECT COUNT(*) as remaining_rows FROM email_provider_settings;

-- Step 5: Show the remaining row
SELECT * FROM email_provider_settings;

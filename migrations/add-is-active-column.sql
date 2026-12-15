-- Migration: Add is_active column to users table
-- Date: November 9, 2025
-- Purpose: Enable soft delete functionality for users

-- Step 1: Add is_active column (default 1 = active)
ALTER TABLE users 
ADD COLUMN IF NOT EXISTS is_active INTEGER DEFAULT 1;

-- Step 2: Set all existing users to active
UPDATE users 
SET is_active = 1 
WHERE is_active IS NULL;

-- Step 3: Create index for performance
CREATE INDEX IF NOT EXISTS idx_users_is_active 
ON users(is_active);

-- Step 4: Add comment to column
COMMENT ON COLUMN users.is_active IS 'User active status: 1=active, 0=soft deleted';

-- Verification query
SELECT 
  COUNT(*) as total_users,
  SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END) as active_users,
  SUM(CASE WHEN is_active = 0 THEN 1 ELSE 0 END) as deleted_users
FROM users;

-- After running this migration:
-- 1. Uncomment soft delete code in server/worker.ts (DELETE endpoint)
-- 2. Uncomment is_active in POST /api/admin/users insert
-- 3. Update GET /api/admin/users to use .or('is_active.eq.1,is_active.is.null')
-- 4. Test user creation, deletion, and listing

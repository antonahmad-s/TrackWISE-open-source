-- Migration: Fix Permissive RLS Policies
-- Date: 2026-01-07
-- Description: Replace overly permissive RLS policies (USING true / WITH CHECK true) with proper security checks

-- ============================================
-- ACTIVITY_LOGS TABLE
-- ============================================
-- Drop and recreate with proper constraints
DROP POLICY IF EXISTS "System can insert activity_logs" ON activity_logs;

CREATE POLICY "Authenticated users can insert their activity logs"
ON activity_logs
FOR INSERT
TO authenticated
WITH CHECK (auth.uid()::text = user_id);

-- ============================================
-- ATTACHMENTS TABLE
-- ============================================
DROP POLICY IF EXISTS "Authenticated users can create attachments" ON attachments;
DROP POLICY IF EXISTS "Authenticated users can delete attachments" ON attachments;

CREATE POLICY "Users can create attachments for bugs they can access"
ON attachments
FOR INSERT
TO authenticated
WITH CHECK (
  auth.uid()::text = user_id
  AND EXISTS (
    SELECT 1 FROM bugs 
    WHERE bugs.id = attachments.bug_id
  )
);

CREATE POLICY "Users can delete their own attachments"
ON attachments
FOR DELETE
TO authenticated
USING (auth.uid()::text = user_id);

-- ============================================
-- BUGS TABLE
-- ============================================
DROP POLICY IF EXISTS "Authenticated users can create bugs" ON bugs;
DROP POLICY IF EXISTS "Authenticated users can update bugs" ON bugs;

CREATE POLICY "Authenticated users can create bugs"
ON bugs
FOR INSERT
TO authenticated
WITH CHECK (auth.uid()::text = reporter_id);

CREATE POLICY "Users can update bugs they created or are assigned to"
ON bugs
FOR UPDATE
TO authenticated
USING (
  auth.uid()::text = reporter_id 
  OR auth.uid()::text = assignee_id
  OR EXISTS (
    SELECT 1 FROM users 
    WHERE users.id = auth.uid()::text 
    AND users.role IN ('admin', 'superadmin')
  )
)
WITH CHECK (
  auth.uid()::text = reporter_id 
  OR auth.uid()::text = assignee_id
  OR EXISTS (
    SELECT 1 FROM users 
    WHERE users.id = auth.uid()::text 
    AND users.role IN ('admin', 'superadmin')
  )
);

-- ============================================
-- COMMENTS TABLE
-- ============================================
DROP POLICY IF EXISTS "Authenticated users can create comments" ON comments;
DROP POLICY IF EXISTS "Authenticated users can delete comments" ON comments;
DROP POLICY IF EXISTS "Authenticated users can update comments" ON comments;

CREATE POLICY "Users can create comments on accessible bugs"
ON comments
FOR INSERT
TO authenticated
WITH CHECK (
  auth.uid()::text = user_id
  AND EXISTS (
    SELECT 1 FROM bugs 
    WHERE bugs.id = comments.bug_id
  )
);

CREATE POLICY "Users can delete their own comments or admins can delete any"
ON comments
FOR DELETE
TO authenticated
USING (
  auth.uid()::text = user_id
  OR EXISTS (
    SELECT 1 FROM users 
    WHERE users.id = auth.uid()::text 
    AND users.role IN ('admin', 'superadmin')
  )
);

CREATE POLICY "Users can update their own comments"
ON comments
FOR UPDATE
TO authenticated
USING (auth.uid()::text = user_id)
WITH CHECK (auth.uid()::text = user_id);

-- ============================================
-- NOTIFICATIONS TABLE
-- ============================================
DROP POLICY IF EXISTS "Authenticated users can create notifications" ON notifications;
DROP POLICY IF EXISTS "Authenticated users can update notifications" ON notifications;
DROP POLICY IF EXISTS "System can create notifications for users" ON notifications;

-- Users can only create notifications for themselves
-- Backend uses service role key for system-generated notifications
CREATE POLICY "Users can create notifications for themselves"
ON notifications
FOR INSERT
TO authenticated
WITH CHECK (auth.uid()::text = user_id);

CREATE POLICY "Users can update their own notifications"
ON notifications
FOR UPDATE
TO authenticated
USING (auth.uid()::text = user_id)
WITH CHECK (auth.uid()::text = user_id);

-- ============================================
-- USERS TABLE
-- ============================================
DROP POLICY IF EXISTS "Authenticated users can update users" ON users;

CREATE POLICY "Users can update their own profile or admins can update any"
ON users
FOR UPDATE
TO authenticated
USING (
  auth.uid()::text = id
  OR EXISTS (
    SELECT 1 FROM users u
    WHERE u.id = auth.uid()::text 
    AND u.role IN ('admin', 'superadmin')
  )
)
WITH CHECK (
  auth.uid()::text = id
  OR EXISTS (
    SELECT 1 FROM users u
    WHERE u.id = auth.uid()::text 
    AND u.role IN ('admin', 'superadmin')
  )
);

-- ============================================
-- VERIFICATION & COMMENTS
-- ============================================
-- Verify RLS is enabled on all tables
DO $$
BEGIN
  -- Enable RLS on all tables if not already enabled
  ALTER TABLE activity_logs ENABLE ROW LEVEL SECURITY;
  ALTER TABLE attachments ENABLE ROW LEVEL SECURITY;
  ALTER TABLE bugs ENABLE ROW LEVEL SECURITY;
  ALTER TABLE comments ENABLE ROW LEVEL SECURITY;
  ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
  ALTER TABLE users ENABLE ROW LEVEL SECURITY;
END $$;

-- Add helpful comments
COMMENT ON POLICY "Authenticated users can insert their activity logs" ON activity_logs IS 'Users can only insert activity logs for themselves';
COMMENT ON POLICY "Users can create attachments for bugs they can access" ON attachments IS 'Users can upload attachments for existing bugs';
COMMENT ON POLICY "Users can delete their own attachments" ON attachments IS 'Users can only delete their own attachments';
COMMENT ON POLICY "Authenticated users can create bugs" ON bugs IS 'Users can create bugs with themselves as reporter';
COMMENT ON POLICY "Users can update bugs they created or are assigned to" ON bugs IS 'Reporter, assignee, or admin can update bugs';
COMMENT ON POLICY "Users can create comments on accessible bugs" ON comments IS 'Users can comment on any bug';
COMMENT ON POLICY "Users can delete their own comments or admins can delete any" ON comments IS 'Users delete own comments, admins delete any';
COMMENT ON POLICY "Users can update their own comments" ON comments IS 'Users can only edit their own comments';
COMMENT ON POLICY "Users can create notifications for themselves" ON notifications IS 'Users can only create notifications for themselves. Backend uses service role for system notifications';
COMMENT ON POLICY "Users can update their own notifications" ON notifications IS 'Users can mark their own notifications as read';
COMMENT ON POLICY "Users can update their own profile or admins can update any" ON users IS 'Users update own profile, admins can update any user';

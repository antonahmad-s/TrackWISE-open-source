-- Enable RLS (Row Level Security) for notification_logs table
-- This fixes the security warning: "RLS Disabled in Public"

-- Step 1: Enable RLS on notification_logs table
ALTER TABLE notification_logs ENABLE ROW LEVEL SECURITY;

-- Step 2: Create policies for different roles

-- Policy 1: Allow authenticated users to read their own notification logs
CREATE POLICY "Users can view notification logs for their notifications"
ON notification_logs
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM notifications
    WHERE notifications.id = notification_logs.notification_id
    AND notifications.user_id::text = (auth.uid())::text
  )
);

-- Policy 2: Allow admins and superadmins to view all notification logs
CREATE POLICY "Admins can view all notification logs"
ON notification_logs
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM users
    WHERE users.id::text = (auth.uid())::text
    AND users.role IN ('admin', 'superadmin')
  )
);

-- Policy 3: Allow system to insert notification logs (for backend logging)
-- This uses service_role to bypass RLS when creating logs
CREATE POLICY "Service role can insert notification logs"
ON notification_logs
FOR INSERT
TO service_role
WITH CHECK (true);

-- Policy 4: Allow authenticated users to insert logs for their own notifications
CREATE POLICY "Users can create logs for their notifications"
ON notification_logs
FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1 FROM notifications
    WHERE notifications.id = notification_logs.notification_id
    AND notifications.user_id::text = (auth.uid())::text
  )
);

-- Policy 5: Only admins can update notification logs
CREATE POLICY "Admins can update notification logs"
ON notification_logs
FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM users
    WHERE users.id::text = (auth.uid())::text
    AND users.role IN ('admin', 'superadmin')
  )
);

-- Policy 6: Only admins can delete notification logs
CREATE POLICY "Admins can delete notification logs"
ON notification_logs
FOR DELETE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM users
    WHERE users.id::text = (auth.uid())::text
    AND users.role IN ('admin', 'superadmin')
  )
);

-- Add comment
COMMENT ON TABLE notification_logs IS 'Notification logs with RLS enabled. Users can only see logs for their own notifications. Admins can see all logs.';

-- Verify RLS is enabled
SELECT 
  schemaname,
  tablename,
  rowsecurity as rls_enabled
FROM pg_tables
WHERE tablename = 'notification_logs';

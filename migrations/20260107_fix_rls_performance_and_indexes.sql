-- Migration: Fix RLS Performance and Add Missing Indexes
-- Date: 2026-01-07
-- Description: 
--   1. Optimize RLS policies by wrapping auth functions with (select ...) to prevent re-evaluation per row
--   2. Add missing indexes for foreign keys to improve query performance
--   3. Fix performance issues identified by Supabase advisor
--
-- References:
--   - https://supabase.com/docs/guides/database/postgres/row-level-security#call-functions-with-select
--   - https://supabase.com/docs/guides/database/database-linter?lint=0003_auth_rls_initplan
--   - https://supabase.com/docs/guides/database/database-linter?lint=0001_unindexed_foreign_keys

-- ============================================
-- BUGS TABLE POLICIES
-- ============================================

-- Drop and recreate: Authenticated users can create bugs
DROP POLICY IF EXISTS "Authenticated users can create bugs" ON public.bugs;
CREATE POLICY "Authenticated users can create bugs" ON public.bugs
  FOR INSERT
  WITH CHECK ((select auth.uid()) IS NOT NULL);

-- Drop and recreate: Users can update bugs they created or are assigned to
DROP POLICY IF EXISTS "Users can update bugs they created or are assigned to" ON public.bugs;
CREATE POLICY "Users can update bugs they created or are assigned to" ON public.bugs
  FOR UPDATE
  USING (
    reporter_id::uuid = (select auth.uid()) 
    OR assignee_id::uuid = (select auth.uid())
  );

-- ============================================
-- ACTIVITY_LOGS TABLE POLICIES
-- ============================================

-- Drop and recreate: Authenticated users can insert their activity logs
DROP POLICY IF EXISTS "Authenticated users can insert their activity logs" ON public.activity_logs;
CREATE POLICY "Authenticated users can insert their activity logs" ON public.activity_logs
  FOR INSERT
  WITH CHECK (user_id::uuid = (select auth.uid()));

-- ============================================
-- ATTACHMENTS TABLE POLICIES
-- ============================================

-- Drop and recreate: Users can create attachments for bugs they can access
DROP POLICY IF EXISTS "Users can create attachments for bugs they can access" ON public.attachments;
CREATE POLICY "Users can create attachments for bugs they can access" ON public.attachments
  FOR INSERT
  WITH CHECK (user_id::uuid = (select auth.uid()));

-- Drop and recreate: Users can delete their own attachments
DROP POLICY IF EXISTS "Users can delete their own attachments" ON public.attachments;
CREATE POLICY "Users can delete their own attachments" ON public.attachments
  FOR DELETE
  USING (user_id::uuid = (select auth.uid()));

-- ============================================
-- COMMENTS TABLE POLICIES
-- ============================================

-- Drop and recreate: Users can create comments on accessible bugs
DROP POLICY IF EXISTS "Users can create comments on accessible bugs" ON public.comments;
CREATE POLICY "Users can create comments on accessible bugs" ON public.comments
  FOR INSERT
  WITH CHECK (user_id::uuid = (select auth.uid()));

-- Drop and recreate: Users can update their own comments
DROP POLICY IF EXISTS "Users can update their own comments" ON public.comments;
CREATE POLICY "Users can update their own comments" ON public.comments
  FOR UPDATE
  USING (user_id::uuid = (select auth.uid()));

-- Drop and recreate: Users can delete their own comments or admins can delete any
DROP POLICY IF EXISTS "Users can delete their own comments or admins can delete any" ON public.comments;
CREATE POLICY "Users can delete their own comments or admins can delete any" ON public.comments
  FOR DELETE
  USING (
    user_id::uuid = (select auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.users 
      WHERE id::uuid = (select auth.uid()) 
      AND role = 'admin'
    )
  );

-- ============================================
-- NOTIFICATIONS TABLE POLICIES
-- ============================================

-- Drop and recreate: Users can create notifications for themselves
DROP POLICY IF EXISTS "Users can create notifications for themselves" ON public.notifications;
CREATE POLICY "Users can create notifications for themselves" ON public.notifications
  FOR INSERT
  WITH CHECK (user_id::uuid = (select auth.uid()));

-- Drop and recreate: Users can update their own notifications
DROP POLICY IF EXISTS "Users can update their own notifications" ON public.notifications;
CREATE POLICY "Users can update their own notifications" ON public.notifications
  FOR UPDATE
  USING (user_id::uuid = (select auth.uid()));

-- ============================================
-- COMMENT_HISTORY TABLE POLICIES
-- ============================================

-- Drop and recreate: Users can create their own comment history
DROP POLICY IF EXISTS "Users can create their own comment history" ON public.comment_history;
CREATE POLICY "Users can create their own comment history" ON public.comment_history
  FOR INSERT
  WITH CHECK (user_id::uuid = (select auth.uid()));

-- ============================================
-- USERS TABLE POLICIES
-- ============================================

-- Drop and recreate: Users can update their own profile or admins can update any
DROP POLICY IF EXISTS "Users can update their own profile or admins can update any" ON public.users;
CREATE POLICY "Users can update their own profile or admins can update any" ON public.users
  FOR UPDATE
  USING (
    id::uuid = (select auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.users 
      WHERE id::uuid = (select auth.uid()) 
      AND role = 'admin'
    )
  );

-- ============================================
-- ADD INDEXES FOR FOREIGN KEYS
-- ============================================

-- Attachments table indexes
CREATE INDEX IF NOT EXISTS idx_attachments_bug_id ON public.attachments(bug_id);
CREATE INDEX IF NOT EXISTS idx_attachments_user_id ON public.attachments(user_id);

-- Bugs table indexes
CREATE INDEX IF NOT EXISTS idx_bugs_assignee_id ON public.bugs(assignee_id);
CREATE INDEX IF NOT EXISTS idx_bugs_reporter_id ON public.bugs(reporter_id);

-- Comment_history table indexes
CREATE INDEX IF NOT EXISTS idx_comment_history_comment_id ON public.comment_history(comment_id);
CREATE INDEX IF NOT EXISTS idx_comment_history_user_id ON public.comment_history(user_id);

-- Comments table indexes
CREATE INDEX IF NOT EXISTS idx_comments_bug_id ON public.comments(bug_id);
CREATE INDEX IF NOT EXISTS idx_comments_user_id ON public.comments(user_id);
CREATE INDEX IF NOT EXISTS idx_comments_edited_by ON public.comments(edited_by);

-- Email_provider_settings table indexes
CREATE INDEX IF NOT EXISTS idx_email_provider_settings_updated_by ON public.email_provider_settings(updated_by);

-- Email_templates table indexes
CREATE INDEX IF NOT EXISTS idx_email_templates_updated_by ON public.email_templates(updated_by);

-- Notification_logs table indexes
CREATE INDEX IF NOT EXISTS idx_notification_logs_notification_id ON public.notification_logs(notification_id);

-- Notifications table indexes
CREATE INDEX IF NOT EXISTS idx_notifications_bug_id ON public.notifications(bug_id);
CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON public.notifications(user_id);

-- Telegram_logs table indexes
CREATE INDEX IF NOT EXISTS idx_telegram_logs_user_id ON public.telegram_logs(user_id);

-- Telegram_provider_settings table indexes
CREATE INDEX IF NOT EXISTS idx_telegram_provider_settings_updated_by ON public.telegram_provider_settings(updated_by);

-- ============================================
-- PERFORMANCE NOTES
-- ============================================

-- This migration addresses the following Supabase advisor warnings:
-- 
-- 1. Auth RLS InitPlan (12 warnings fixed):
--    - bugs: "Authenticated users can create bugs"
--    - bugs: "Users can update bugs they created or are assigned to"
--    - activity_logs: "Authenticated users can insert their activity logs"
--    - attachments: "Users can create attachments for bugs they can access"
--    - attachments: "Users can delete their own attachments"
--    - comments: "Users can create comments on accessible bugs"
--    - comments: "Users can update their own comments"
--    - comments: "Users can delete their own comments or admins can delete any"
--    - notifications: "Users can create notifications for themselves"
--    - notifications: "Users can update their own notifications"
--    - comment_history: "Users can create their own comment history"
--    - users: "Users can update their own profile or admins can update any"
--
-- 2. Unindexed Foreign Keys (17 warnings fixed):
--    All foreign keys now have covering indexes for optimal query performance.
--
-- 3. Unused Indexes (5 warnings):
--    The following indexes are reported as unused but kept for now:
--    - idx_activity_logs_bug_id
--    - idx_activity_logs_user_id
--    - idx_security_config_updated_by
--    - idx_security_events_user_id
--    - idx_user_sessions_user_id
--
--    Consider dropping these in a future migration if confirmed unused after monitoring.

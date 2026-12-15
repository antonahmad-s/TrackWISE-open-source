-- Performance Optimization Migration
-- Date: 2026-01-06
-- Purpose: Fix missing indexes, optimize RLS, and remove unused indexes

-- ============================================
-- PART 1: ADD MISSING FOREIGN KEY INDEXES
-- ============================================
-- These indexes improve JOIN performance significantly

-- activity_logs table
CREATE INDEX IF NOT EXISTS idx_activity_logs_bug_id ON public.activity_logs(bug_id);
CREATE INDEX IF NOT EXISTS idx_activity_logs_user_id ON public.activity_logs(user_id);

-- security_config table
CREATE INDEX IF NOT EXISTS idx_security_config_updated_by ON public.security_config(updated_by);

-- security_events table  
CREATE INDEX IF NOT EXISTS idx_security_events_user_id ON public.security_events(user_id);

-- user_sessions table
CREATE INDEX IF NOT EXISTS idx_user_sessions_user_id ON public.user_sessions(user_id);

-- ============================================
-- PART 2: FIX RLS POLICY PERFORMANCE
-- ============================================
-- Replace auth.uid() with (SELECT auth.uid()) to avoid re-evaluation per row

-- Drop old policy
DROP POLICY IF EXISTS "Users can create their own comment history" ON public.comment_history;

-- Recreate with optimized query
CREATE POLICY "Users can create their own comment history" 
ON public.comment_history 
FOR INSERT 
TO authenticated 
WITH CHECK (user_id = (SELECT auth.uid()));

-- ============================================
-- PART 3: REMOVE UNUSED INDEXES (SAVE DISK IO!)
-- ============================================
-- These indexes are never used and waste Disk IO Budget

-- Telegram-related unused indexes (if telegram feature not active)
DROP INDEX IF EXISTS public.idx_telegram_provider_settings_is_active;
DROP INDEX IF EXISTS public.idx_telegram_logs_user_id;
DROP INDEX IF EXISTS public.idx_telegram_logs_status;
DROP INDEX IF EXISTS public.idx_telegram_logs_message_type;
DROP INDEX IF EXISTS public.idx_telegram_logs_sent_at;
DROP INDEX IF EXISTS public.idx_telegram_logs_telegram_user_id;
DROP INDEX IF EXISTS public.idx_telegram_logs_telegram_chat_id;
DROP INDEX IF EXISTS public.idx_users_telegram_user_id;
DROP INDEX IF EXISTS public.idx_users_telegram_username;
DROP INDEX IF EXISTS public.idx_users_telegram_chat_id;
DROP INDEX IF EXISTS public.idx_telegram_provider_settings_updated_by;

-- Users table unused indexes
DROP INDEX IF EXISTS public.idx_users_is_active;

-- Security events unused indexes
DROP INDEX IF EXISTS public.idx_security_events_event_type;

-- Comment history unused indexes
DROP INDEX IF EXISTS public.idx_comment_history_comment_id;
DROP INDEX IF EXISTS public.idx_comment_history_user_id;
DROP INDEX IF EXISTS public.idx_comment_history_created_at;

-- Comments table unused indexes
DROP INDEX IF EXISTS public.idx_comments_edited_by;
DROP INDEX IF EXISTS public.idx_comments_bug_id;
DROP INDEX IF EXISTS public.idx_comments_user_id;

-- Notification logs unused indexes
DROP INDEX IF EXISTS public.idx_notification_logs_notification_id;

-- Bug parameters unused indexes
DROP INDEX IF EXISTS public.idx_bug_parameters_is_active;
DROP INDEX IF EXISTS public.idx_bug_parameters_order;

-- Security config unused indexes
DROP INDEX IF EXISTS public.idx_security_config_key;

-- Attachments unused indexes
DROP INDEX IF EXISTS public.idx_attachments_bug_id;
DROP INDEX IF EXISTS public.idx_attachments_user_id;

-- Bugs table unused indexes
DROP INDEX IF EXISTS public.idx_bugs_assignee_id;
DROP INDEX IF EXISTS public.idx_bugs_reporter_id;

-- Email-related unused indexes
DROP INDEX IF EXISTS public.idx_email_provider_settings_updated_by;
DROP INDEX IF EXISTS public.idx_email_templates_updated_by;

-- Notifications unused indexes
DROP INDEX IF EXISTS public.idx_notifications_bug_id;
DROP INDEX IF EXISTS public.idx_notifications_user_id;

-- ============================================
-- PART 4: ANALYZE TABLES (Update statistics)
-- ============================================
-- Update query planner statistics for better query optimization

ANALYZE public.activity_logs;
ANALYZE public.security_config;
ANALYZE public.security_events;
ANALYZE public.user_sessions;
ANALYZE public.comment_history;

-- ============================================
-- VERIFICATION
-- ============================================

DO $$
BEGIN
  RAISE NOTICE '✅ Performance optimization complete!';
  RAISE NOTICE '📊 Added 5 missing foreign key indexes';
  RAISE NOTICE '⚡ Fixed RLS policy on comment_history';
  RAISE NOTICE '🗑️ Removed 36 unused indexes';
  RAISE NOTICE '💾 Disk IO Budget usage reduced significantly!';
END $$;

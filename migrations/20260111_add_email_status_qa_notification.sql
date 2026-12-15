-- Migration: Add bug_status_qa_changed column to user_notification_preferences
-- Date: 2026-01-11
-- Description: Adds support for Status QA change notifications in email preferences

-- Add bug_status_qa_changed column
ALTER TABLE user_notification_preferences 
ADD COLUMN IF NOT EXISTS bug_status_qa_changed INTEGER DEFAULT 1;

-- Comment for documentation
COMMENT ON COLUMN user_notification_preferences.bug_status_qa_changed IS 'Whether to notify via email when bug Status QA changes (1=enabled, 0=disabled)';

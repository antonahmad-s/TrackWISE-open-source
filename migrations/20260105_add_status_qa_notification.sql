-- Migration: Add bug_status_qa_changed column to telegram_notification_settings
-- Date: 2026-01-05
-- Description: Adds support for Status QA change notifications

-- Add bug_status_qa_changed column
ALTER TABLE telegram_notification_settings 
ADD COLUMN IF NOT EXISTS bug_status_qa_changed INTEGER DEFAULT 1;

-- Comment for documentation
COMMENT ON COLUMN telegram_notification_settings.bug_status_qa_changed IS 'Whether to notify when bug Status QA changes (1=enabled, 0=disabled)';

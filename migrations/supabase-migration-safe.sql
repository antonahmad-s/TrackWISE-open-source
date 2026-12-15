-- ============================================
-- TrackWISE Database Migration Script
-- Safe to run multiple times - uses IF NOT EXISTS and ON CONFLICT
-- Run this script in your Supabase SQL Editor
-- ============================================

-- ============================================
-- 1. Create Enums (Safe to run multiple times)
-- ============================================

-- Create parameter type enum if it doesn't exist
DO $$ BEGIN
    CREATE TYPE "public"."parameter_type" AS ENUM('select', 'text', 'textarea', 'multiselect', 'number', 'date', 'datetime');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- Create email status enum if it doesn't exist
DO $$ BEGIN
    CREATE TYPE "public"."email_status" AS ENUM('sent', 'delivered', 'bounced', 'complained', 'failed');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- ============================================
-- 2. Create Tables (Safe with IF NOT EXISTS)
-- ============================================

-- Bug Parameters Table
CREATE TABLE IF NOT EXISTS bug_parameters (
  id VARCHAR(36) PRIMARY KEY DEFAULT gen_random_uuid(),
  field TEXT NOT NULL UNIQUE,
  field_label TEXT NOT NULL,
  type parameter_type NOT NULL DEFAULT 'text',
  options TEXT[],
  min_value INTEGER,
  max_value INTEGER,
  required INTEGER NOT NULL DEFAULT 0,
  placeholder TEXT,
  help_text TEXT,
  "order" INTEGER NOT NULL DEFAULT 100,
  is_active INTEGER NOT NULL DEFAULT 1,
  is_system_field INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

-- Email Logs Table
CREATE TABLE IF NOT EXISTS "email_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"recipient_email" text NOT NULL,
	"recipient_name" text NOT NULL,
	"subject" text NOT NULL,
	"notification_type" text NOT NULL,
	"status" "email_status" NOT NULL,
	"message_id" text,
	"error_message" text,
	"sent_at" timestamp NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);

-- Notification Logs Table
CREATE TABLE IF NOT EXISTS notification_logs (
  id SERIAL PRIMARY KEY,
  notification_id VARCHAR(36) REFERENCES notifications(id) ON DELETE CASCADE,
  event_type VARCHAR(50) NOT NULL,
  status VARCHAR(20) NOT NULL,
  message TEXT,
  details JSONB,
  created_at TIMESTAMP DEFAULT NOW()
);

-- Email Provider Settings Table
CREATE TABLE IF NOT EXISTS email_provider_settings (
  id SERIAL PRIMARY KEY,
  provider VARCHAR(20) DEFAULT 'smtp',
  smtp_host VARCHAR(255),
  smtp_port INTEGER DEFAULT 587,
  smtp_secure BOOLEAN DEFAULT false,
  smtp_user VARCHAR(255),
  smtp_pass VARCHAR(255),
  api_key TEXT,
  mailersend_base_url VARCHAR(255) DEFAULT 'https://api.mailersend.com/v1',
  mailersend_from_email VARCHAR(255),
  mailersend_from_name VARCHAR(255) DEFAULT 'TrackWise',
  mailersend_template_bug_assigned VARCHAR(255),
  mailersend_template_bug_status_changed VARCHAR(255),
  mailersend_template_bug_commented VARCHAR(255),
  mailersend_template_bug_created VARCHAR(255),
  mailersend_template_bug_updated VARCHAR(255),
  mailersend_template_test_email VARCHAR(255),
  from_email VARCHAR(255),
  from_name VARCHAR(255),
  updated_at TIMESTAMP DEFAULT NOW(),
  updated_by VARCHAR(36) REFERENCES users(id)
);

-- Email Templates Table
CREATE TABLE IF NOT EXISTS email_templates (
  id SERIAL PRIMARY KEY,
  unified_subject TEXT DEFAULT 'TrackWISE — Bug Notification: {bug_title}',
  unified_body TEXT,
  unified_text TEXT,
  updated_at TIMESTAMP DEFAULT NOW(),
  updated_by VARCHAR(36) REFERENCES users(id)
);

-- Telegram Provider Settings Table
CREATE TABLE IF NOT EXISTS telegram_provider_settings (
  id SERIAL PRIMARY KEY,
  bot_token TEXT,
  bot_username TEXT,
  webhook_url TEXT,
  is_active INTEGER DEFAULT 1,
  max_retries INTEGER DEFAULT 3,
  retry_delay_seconds INTEGER DEFAULT 30,
  rate_limit_per_minute INTEGER DEFAULT 30,
  updated_at TIMESTAMP DEFAULT NOW(),
  updated_by VARCHAR(36) REFERENCES users(id)
);

-- Telegram Logs Table
CREATE TABLE IF NOT EXISTS telegram_logs (
	"id" serial PRIMARY KEY NOT NULL,
	"telegram_user_id" text,
	"telegram_chat_id" text,
	"user_id" varchar(36) REFERENCES users(id),
	"message_type" text NOT NULL,
	"message_text" text NOT NULL,
	"status" text NOT NULL,
	"message_id" text,
	"error_message" text,
	"retry_count" integer DEFAULT 0,
	"sent_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);

-- Telegram Notification Settings Table
CREATE TABLE IF NOT EXISTS telegram_notification_settings (
  id SERIAL PRIMARY KEY,
  user_id VARCHAR(36) REFERENCES users(id) ON DELETE CASCADE,
  bug_assigned INTEGER DEFAULT 1,
  bug_status_changed INTEGER DEFAULT 1,
  bug_commented INTEGER DEFAULT 1,
  bug_created INTEGER DEFAULT 0,
  bug_updated INTEGER DEFAULT 0,
  telegram_enabled INTEGER DEFAULT 1,
  updated_at TIMESTAMP DEFAULT NOW(),
  UNIQUE(user_id)
);

-- ============================================
-- 3. Create Indexes (Safe with IF NOT EXISTS)
-- ============================================

CREATE INDEX IF NOT EXISTS idx_bug_parameters_field ON bug_parameters(field);
CREATE INDEX IF NOT EXISTS idx_bug_parameters_is_active ON bug_parameters(is_active);
CREATE INDEX IF NOT EXISTS idx_bug_parameters_order ON bug_parameters("order");

CREATE INDEX IF NOT EXISTS "idx_email_logs_recipient_email" ON "email_logs" USING btree ("recipient_email");
CREATE INDEX IF NOT EXISTS "idx_email_logs_status" ON "email_logs" USING btree ("status");
CREATE INDEX IF NOT EXISTS "idx_email_logs_sent_at" ON "email_logs" USING btree ("sent_at");
CREATE INDEX IF NOT EXISTS "idx_email_logs_message_id" ON "email_logs" USING btree ("message_id");

CREATE INDEX IF NOT EXISTS idx_notification_logs_notification_id ON notification_logs(notification_id);
CREATE INDEX IF NOT EXISTS idx_notification_logs_event_type ON notification_logs(event_type);
CREATE INDEX IF NOT EXISTS idx_notification_logs_status ON notification_logs(status);
CREATE INDEX IF NOT EXISTS idx_notification_logs_created_at ON notification_logs(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_telegram_provider_settings_is_active ON telegram_provider_settings(is_active);

CREATE INDEX IF NOT EXISTS "idx_telegram_logs_user_id" ON "telegram_logs" USING btree ("user_id");
CREATE INDEX IF NOT EXISTS "idx_telegram_logs_status" ON "telegram_logs" USING btree ("status");
CREATE INDEX IF NOT EXISTS "idx_telegram_logs_message_type" ON "telegram_logs" USING btree ("message_type");
CREATE INDEX IF NOT EXISTS "idx_telegram_logs_sent_at" ON "telegram_logs" USING btree ("sent_at");
CREATE INDEX IF NOT EXISTS "idx_telegram_logs_telegram_user_id" ON "telegram_logs" USING btree ("telegram_user_id");

CREATE INDEX IF NOT EXISTS idx_telegram_notification_settings_user_id ON telegram_notification_settings(user_id);

-- ============================================
-- 4. Add Columns to Users Table (Safe with IF NOT EXISTS)
-- ============================================

ALTER TABLE users ADD COLUMN IF NOT EXISTS telegram_user_id TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS telegram_username TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS telegram_chat_id TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS telegram_notifications_enabled INTEGER DEFAULT 1;

-- ============================================
-- 5. Enable Row Level Security (RLS)
-- ============================================

ALTER TABLE bug_parameters ENABLE ROW LEVEL SECURITY;
ALTER TABLE email_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE email_provider_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE email_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE telegram_provider_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE telegram_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE telegram_notification_settings ENABLE ROW LEVEL SECURITY;

-- Enable RLS on roles and permissions if they exist
DO $$ BEGIN
    ALTER TABLE roles ENABLE ROW LEVEL SECURITY;
EXCEPTION WHEN undefined_table THEN NULL; END $$;

DO $$ BEGIN
    ALTER TABLE permissions ENABLE ROW LEVEL SECURITY;
EXCEPTION WHEN undefined_table THEN NULL; END $$;

-- ============================================
-- 6. Create RLS Policies (Safe with DO $$ BEGIN ... EXCEPTION)
-- ============================================

-- Bug parameters policies
DO $$ BEGIN
  CREATE POLICY "Bug parameters are viewable by all authenticated users" ON bug_parameters
    FOR SELECT USING (auth.role() = 'authenticated');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY "Bug parameters are manageable by admins" ON bug_parameters
    FOR ALL USING (
      EXISTS (
        SELECT 1 FROM users
        WHERE users.id::text = auth.uid()::text
        AND users.role IN ('admin', 'superadmin')
      )
    );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Email logs policies (admin only)
DO $$ BEGIN
  CREATE POLICY "Email logs are viewable by admins" ON email_logs
    FOR SELECT USING (
      EXISTS (
        SELECT 1 FROM users
        WHERE users.id::text = auth.uid()::text
        AND users.role IN ('admin', 'superadmin')
      )
    );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Notification logs policies (admin only)
DO $$ BEGIN
  CREATE POLICY "Notification logs are viewable by admins" ON notification_logs
    FOR SELECT USING (
      EXISTS (
        SELECT 1 FROM users
        WHERE users.id::text = auth.uid()::text
        AND users.role IN ('admin', 'superadmin')
      )
    );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Email provider settings policies (admin only)
DO $$ BEGIN
  CREATE POLICY "Email provider settings are viewable by admins" ON email_provider_settings
    FOR SELECT USING (
      EXISTS (
        SELECT 1 FROM users
        WHERE users.id::text = auth.uid()::text
        AND users.role IN ('admin', 'superadmin')
      )
    );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY "Email provider settings are updatable by admins" ON email_provider_settings
    FOR ALL USING (
      EXISTS (
        SELECT 1 FROM users
        WHERE users.id::text = auth.uid()::text
        AND users.role IN ('admin', 'superadmin')
      )
    );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Email templates policies (admin only)
DO $$ BEGIN
  CREATE POLICY "Email templates are viewable by admins" ON email_templates
    FOR SELECT USING (
      EXISTS (
        SELECT 1 FROM users
        WHERE users.id::text = auth.uid()::text
        AND users.role IN ('admin', 'superadmin')
      )
    );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY "Email templates are updatable by admins" ON email_templates
    FOR ALL USING (
      EXISTS (
        SELECT 1 FROM users
        WHERE users.id::text = auth.uid()::text
        AND users.role IN ('admin', 'superadmin')
      )
    );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Telegram provider settings policies (admin only)
DO $$ BEGIN
  CREATE POLICY "Telegram provider settings are viewable by admins" ON telegram_provider_settings
    FOR SELECT USING (
      EXISTS (
        SELECT 1 FROM users
        WHERE users.id::text = auth.uid()::text
        AND users.role IN ('admin', 'superadmin')
      )
    );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY "Telegram provider settings are updatable by admins" ON telegram_provider_settings
    FOR ALL USING (
      EXISTS (
        SELECT 1 FROM users
        WHERE users.id::text = auth.uid()::text
        AND users.role IN ('admin', 'superadmin')
      )
    );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Telegram logs policies (users can view their own, admins can view all)
DO $$ BEGIN
  CREATE POLICY "Telegram logs are viewable by message recipients and admins" ON telegram_logs
    FOR SELECT USING (
      user_id::text = auth.uid()::text OR
      EXISTS (
        SELECT 1 FROM users
        WHERE users.id::text = auth.uid()::text
        AND users.role IN ('admin', 'superadmin')
      )
    );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Telegram notification settings policies (users manage their own)
DO $$ BEGIN
  CREATE POLICY "Users can view their own Telegram notification settings" ON telegram_notification_settings
    FOR SELECT USING (user_id::text = auth.uid()::text);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY "Users can update their own Telegram notification settings" ON telegram_notification_settings
    FOR ALL USING (user_id::text = auth.uid()::text);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Roles policies (if table exists)
DO $$ BEGIN
  CREATE POLICY "Roles are viewable by all authenticated users" ON roles
    FOR SELECT USING (auth.role() = 'authenticated');
EXCEPTION WHEN duplicate_object OR undefined_table THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY "Roles are manageable by admins" ON roles
    FOR ALL USING (
      EXISTS (
        SELECT 1 FROM users
        WHERE users.id::text = auth.uid()::text
        AND users.role IN ('admin', 'superadmin')
      )
    );
EXCEPTION WHEN duplicate_object OR undefined_table THEN NULL; END $$;

-- Permissions policies (if table exists)
DO $$ BEGIN
  CREATE POLICY "Permissions are viewable by all authenticated users" ON permissions
    FOR SELECT USING (auth.role() = 'authenticated');
EXCEPTION WHEN duplicate_object OR undefined_table THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY "Permissions are manageable by admins" ON permissions
    FOR ALL USING (
      EXISTS (
        SELECT 1 FROM users
        WHERE users.id::text = auth.uid()::text
        AND users.role IN ('admin', 'superadmin')
      )
    );
EXCEPTION WHEN duplicate_object OR undefined_table THEN NULL; END $$;

-- ============================================
-- 7. Insert Default Data (Safe with WHERE NOT EXISTS)
-- ============================================

-- Insert default email provider settings
INSERT INTO email_provider_settings (
  provider, smtp_host, smtp_port, smtp_secure, smtp_user, smtp_pass,
  api_key, mailersend_base_url, mailersend_from_email, mailersend_from_name,
  from_email, from_name
)
SELECT
  'smtp', '', 587, false, '', '',
  '', 'https://api.mailersend.com/v1', '', 'TrackWise',
  '', ''
WHERE NOT EXISTS (SELECT 1 FROM email_provider_settings LIMIT 1);

-- Insert default email templates
INSERT INTO email_templates (unified_subject, unified_body, unified_text)
SELECT
  'TrackWISE — Bug Notification: {bug_title}',
  '
    <div style="font-family: -apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; background-color: #ffffff;">
      <div style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); padding: 30px; border-radius: 12px; margin-bottom: 20px; color: white;">
        <h1 style="margin: 0; font-size: 24px; font-weight: 600; text-align: center;">TrackWISE — Bug Notification</h1>
      </div>

      <div style="background: #f8f9fa; padding: 25px; border-radius: 8px; margin-bottom: 20px; border-left: 4px solid #667eea;">
        <p style="margin: 0 0 15px 0; font-size: 16px; color: #333;"><strong>Hello {user_name},</strong></p>

        <div style="background: white; padding: 20px; border-radius: 6px; border: 1px solid #e9ecef;">
          <p style="margin: 0 0 10px 0; font-size: 14px; color: #6c757d;"><strong>Project:</strong> {project_name} | <strong>Bug:</strong> {bug_title} (ID: {bug_id}) | <strong>Status:</strong> {bug_status}</p>

          <p style="margin: 0 0 10px 0; font-size: 14px;"><strong>Summary:</strong> {bug_summary}</p>
          <p style="margin: 0 0 10px 0; font-size: 14px;"><strong>Assigned to:</strong> {assigned_user}</p>
          <p style="margin: 0 0 15px 0; font-size: 14px;"><strong>Priority:</strong> {priority} | <strong>Severity:</strong> {severity}</p>
          <p style="margin: 0 0 15px 0; font-size: 14px;"><strong>Reported on:</strong> {report_date}</p>

          <p style="margin: 0; font-size: 14px; color: #495057;">{notification_message}</p>
        </div>

        <div style="text-align: center; margin: 25px 0;">
          <a href="{bug_link}" style="display: inline-block; padding: 12px 24px; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; text-decoration: none; border-radius: 6px; font-weight: 500; font-size: 16px;">View Bug Details</a>
        </div>
      </div>

      <div style="text-align: center; color: #6c757d; font-size: 12px; border-top: 1px solid #e9ecef; padding-top: 20px;">
        <p style="margin: 0 0 10px 0;">— Sent automatically by TrackWISE</p>
        <p style="margin: 0 0 10px 0;">© {current_year} TrackWISE.</p>
        <p style="margin: 0;"><a href="{app_url}" style="color: #667eea; text-decoration: none;">Manage bugs faster at {app_url}</a></p>
      </div>
    </div>
  ',
  '
TrackWISE — Bug Notification

Project: {project_name} | Bug: {bug_title} (ID: {bug_id}) | Status: {bug_status}

Summary: {bug_summary}
Assigned to: {assigned_user}
Priority: {priority} | Severity: {severity}
Reported on: {report_date}

{notification_message}

View bug details: {bug_link}
— Sent automatically by TrackWISE

© {current_year} TrackWISE.

Manage bugs faster at {app_url}
  '
WHERE NOT EXISTS (SELECT 1 FROM email_templates LIMIT 1);

-- Insert default telegram provider settings
INSERT INTO telegram_provider_settings (
  bot_token, bot_username, is_active, max_retries, retry_delay_seconds, rate_limit_per_minute
)
SELECT
  '', '', 0, 3, 30, 30
WHERE NOT EXISTS (SELECT 1 FROM telegram_provider_settings LIMIT 1);

-- Insert default notification settings for all existing users
INSERT INTO telegram_notification_settings (
  user_id, bug_assigned, bug_status_changed, bug_commented, bug_created, bug_updated, telegram_enabled
)
SELECT
  u.id, 1, 1, 1, 0, 0, 1
FROM users u
WHERE NOT EXISTS (
  SELECT 1 FROM telegram_notification_settings tns WHERE tns.user_id = u.id
);

-- ============================================
-- 8. Insert Permissions (Safe with ON CONFLICT)
-- ============================================

INSERT INTO permissions (permission_id, name, description, category, is_system) VALUES
  ('bugs.view', 'View Bugs', 'Can view bug reports', 'bugs', 1),
  ('bugs.create', 'Create Bugs', 'Can create new bug reports', 'bugs', 1),
  ('bugs.edit', 'Edit Bugs', 'Can edit bug reports', 'bugs', 1),
  ('bugs.delete', 'Delete Bugs', 'Can delete bug reports', 'bugs', 1),
  ('bugs.assign', 'Assign Bugs', 'Can assign bugs to users', 'bugs', 1),
  ('comments.create', 'Create Comments', 'Can add comments to bugs', 'comments', 1),
  ('comments.edit', 'Edit Comments', 'Can edit own comments', 'comments', 1),
  ('comments.delete', 'Delete Comments', 'Can delete comments', 'comments', 1),
  ('users.view', 'View Users', 'Can view user list', 'users', 1),
  ('users.create', 'Create Users', 'Can create new users', 'users', 1),
  ('users.edit', 'Edit Users', 'Can edit user profiles', 'users', 1),
  ('users.delete', 'Delete Users', 'Can delete users', 'users', 1),
  ('settings.view', 'View Settings', 'Can view system settings', 'settings', 1),
  ('settings.edit', 'Edit Settings', 'Can modify system settings', 'settings', 1),
  ('email.view', 'View Email Settings', 'Can view email provider and notification settings', 'email', 1),
  ('email.edit', 'Edit Email Settings', 'Can modify email provider and notification settings', 'email', 1),
  ('email.send', 'Send Test Emails', 'Can send test emails and notifications', 'email', 1),
  ('email.logs', 'View Email Logs', 'Can view email delivery logs and history', 'email', 1),
  ('telegram.view', 'View Telegram Settings', 'Can view Telegram provider and notification settings', 'telegram', 1),
  ('telegram.edit', 'Edit Telegram Settings', 'Can modify Telegram provider and notification settings', 'telegram', 1),
  ('telegram.send', 'Send Test Telegram Messages', 'Can send test Telegram messages and notifications', 'telegram', 1),
  ('telegram.logs', 'View Telegram Logs', 'Can view Telegram delivery logs and history', 'telegram', 1),
  ('reports.view', 'View Reports', 'Can view reports and analytics', 'reports', 1),
  ('reports.export', 'Export Reports', 'Can export reports', 'reports', 1),
  ('admin.dashboard', 'Admin Dashboard', 'Access to admin dashboard', 'admin', 1),
  ('admin.logs', 'View Logs', 'Can view system logs', 'admin', 1),
  ('admin.backup', 'Manage Backups', 'Can create and manage backups', 'admin', 1)
ON CONFLICT (permission_id) DO NOTHING;

-- ============================================
-- 9. Insert Roles (Safe with ON CONFLICT)
-- ============================================

INSERT INTO roles (name, display_name, description, permissions, is_system, sort_order, color) VALUES
  ('superadmin', 'Super Admin', 'Full system access with all permissions', '["*"]', 1, 1, '#dc2626'),
  ('admin', 'Admin', 'Administrative access with user management', '["bugs.view","bugs.create","bugs.edit","bugs.delete","bugs.assign","comments.create","comments.edit","comments.delete","users.view","users.create","users.edit","users.delete","settings.view","settings.edit","email.view","email.edit","email.send","email.logs","telegram.view","telegram.edit","telegram.send","telegram.logs","reports.view","reports.export","admin.dashboard","admin.logs","admin.backup"]', 1, 2, '#ea580c'),
  ('qa', 'QA Tester', 'Quality assurance testing and bug reporting', '["bugs.view","bugs.create","bugs.edit","comments.create"]', 1, 3, '#16a34a'),
  ('be', 'Backend Developer', 'Backend development team member', '["bugs.view","bugs.edit","comments.create"]', 1, 4, '#2563eb'),
  ('fe', 'Frontend Developer', 'Frontend development team member', '["bugs.view","bugs.edit","comments.create"]', 1, 5, '#7c3aed'),
  ('mobile', 'Mobile Developer', 'Mobile development team member', '["bugs.view","bugs.edit","comments.create"]', 1, 6, '#0891b2'),
  ('pm', 'Project Manager', 'Project management with read-only access', '["bugs.view","bugs.create","bugs.assign","comments.create","reports.view","reports.export"]', 1, 7, '#c2410c')
ON CONFLICT (name) DO NOTHING;

-- ============================================
-- 10. Add Comments to Tables
-- ============================================

COMMENT ON TABLE bug_parameters IS 'Dynamic bug report parameters configuration';
COMMENT ON TABLE email_logs IS 'Logs all email deliveries for debugging and monitoring';
COMMENT ON TABLE notification_logs IS 'Logs all notification events for debugging and monitoring';
COMMENT ON TABLE email_provider_settings IS 'Email provider configuration (SMTP, MailerSend, etc.)';
COMMENT ON TABLE email_templates IS 'Unified email templates for all notification types';
COMMENT ON TABLE telegram_provider_settings IS 'Telegram bot configuration and settings';
COMMENT ON TABLE telegram_logs IS 'Logs all Telegram message deliveries for debugging and monitoring';
COMMENT ON TABLE telegram_notification_settings IS 'User preferences for Telegram notification types';

COMMENT ON COLUMN users.telegram_user_id IS 'Telegram user ID for bot integration';
COMMENT ON COLUMN users.telegram_username IS 'Telegram username (@username format)';
COMMENT ON COLUMN users.telegram_chat_id IS 'Telegram chat ID for direct messaging';
COMMENT ON COLUMN users.telegram_notifications_enabled IS 'Whether user wants Telegram notifications (1=yes, 0=no)';

COMMENT ON COLUMN telegram_notification_settings.bug_assigned IS 'Notify when bug is assigned to user (1=yes, 0=no)';
COMMENT ON COLUMN telegram_notification_settings.bug_status_changed IS 'Notify when assigned bug status changes (1=yes, 0=no)';
COMMENT ON COLUMN telegram_notification_settings.bug_commented IS 'Notify when someone comments on user bugs (1=yes, 0=no)';
COMMENT ON COLUMN telegram_notification_settings.bug_created IS 'Notify when new bugs are created (1=yes, 0=no)';
COMMENT ON COLUMN telegram_notification_settings.bug_updated IS 'Notify when bugs are updated (1=yes, 0=no)';
COMMENT ON COLUMN telegram_notification_settings.telegram_enabled IS 'Master switch for all Telegram notifications (1=yes, 0=no)';

-- ============================================
-- 11. Verification Query
-- ============================================

-- Check if all tables were created successfully
SELECT
  'bug_parameters' as table_name,
  CASE WHEN EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'bug_parameters' AND table_schema = 'public') THEN '✅ EXISTS' ELSE '❌ MISSING' END as status
UNION ALL
SELECT
  'email_logs' as table_name,
  CASE WHEN EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'email_logs' AND table_schema = 'public') THEN '✅ EXISTS' ELSE '❌ MISSING' END as status
UNION ALL
SELECT
  'notification_logs' as table_name,
  CASE WHEN EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'notification_logs' AND table_schema = 'public') THEN '✅ EXISTS' ELSE '❌ MISSING' END as status
UNION ALL
SELECT
  'email_provider_settings' as table_name,
  CASE WHEN EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'email_provider_settings' AND table_schema = 'public') THEN '✅ EXISTS' ELSE '❌ MISSING' END as status
UNION ALL
SELECT
  'email_templates' as table_name,
  CASE WHEN EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'email_templates' AND table_schema = 'public') THEN '✅ EXISTS' ELSE '❌ MISSING' END as status
UNION ALL
SELECT
  'telegram_provider_settings' as table_name,
  CASE WHEN EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'telegram_provider_settings' AND table_schema = 'public') THEN '✅ EXISTS' ELSE '❌ MISSING' END as status
UNION ALL
SELECT
  'telegram_logs' as table_name,
  CASE WHEN EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'telegram_logs' AND table_schema = 'public') THEN '✅ EXISTS' ELSE '❌ MISSING' END as status
UNION ALL
SELECT
  'telegram_notification_settings' as table_name,
  CASE WHEN EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'telegram_notification_settings' AND table_schema = 'public') THEN '✅ EXISTS' ELSE '❌ MISSING' END as status
ORDER BY table_name;

-- ============================================
-- MIGRATION COMPLETE
-- ============================================

-- Display completion message
SELECT '🎉 Database migration completed successfully! All required tables, policies, and default data have been created.' as message;
SELECT '📋 Next steps:' as info;
SELECT '1. Configure your email provider settings in email_provider_settings table' as step1;
SELECT '2. Configure your Telegram bot settings in telegram_provider_settings table' as step2;
SELECT '3. Update email templates in email_templates table if needed' as step3;
SELECT '4. Test the notification system' as step4;
<parameter name="filePath">c:\Users\Anton Ahmad Susilo\Documents\Anton\QA\BugTrackPro\scripts\supabase-migration-safe.sql
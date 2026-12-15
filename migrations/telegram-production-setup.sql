-- ============================================
-- TELEGRAM BOT PRODUCTION SETUP
-- ============================================
-- Run this script in Supabase SQL Editor to enable Telegram features
-- Date: November 3, 2025
-- ============================================

-- ============================================
-- 1. CREATE TABLES
-- ============================================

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
  id SERIAL PRIMARY KEY,
  telegram_user_id TEXT,
  telegram_chat_id TEXT,
  user_id VARCHAR(36) REFERENCES users(id),
  message_type TEXT NOT NULL,
  message_text TEXT NOT NULL,
  status TEXT NOT NULL,
  message_id TEXT,
  error_message TEXT,
  retry_count INTEGER DEFAULT 0,
  sent_at TIMESTAMP,
  created_at TIMESTAMP DEFAULT NOW() NOT NULL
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
-- 2. CREATE INDEXES
-- ============================================

CREATE INDEX IF NOT EXISTS idx_telegram_provider_settings_is_active 
  ON telegram_provider_settings(is_active);

CREATE INDEX IF NOT EXISTS idx_telegram_logs_user_id 
  ON telegram_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_telegram_logs_status 
  ON telegram_logs(status);
CREATE INDEX IF NOT EXISTS idx_telegram_logs_message_type 
  ON telegram_logs(message_type);
CREATE INDEX IF NOT EXISTS idx_telegram_logs_sent_at 
  ON telegram_logs(sent_at);
CREATE INDEX IF NOT EXISTS idx_telegram_logs_telegram_user_id 
  ON telegram_logs(telegram_user_id);
CREATE INDEX IF NOT EXISTS idx_telegram_logs_telegram_chat_id 
  ON telegram_logs(telegram_chat_id);

CREATE INDEX IF NOT EXISTS idx_telegram_notification_settings_user_id 
  ON telegram_notification_settings(user_id);

-- ============================================
-- 3. ADD COLUMNS TO USERS TABLE
-- ============================================

ALTER TABLE users ADD COLUMN IF NOT EXISTS telegram_user_id TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS telegram_username TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS telegram_chat_id TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS telegram_notifications_enabled INTEGER DEFAULT 1;

-- Create indexes on new user columns
CREATE INDEX IF NOT EXISTS idx_users_telegram_user_id 
  ON users(telegram_user_id);
CREATE INDEX IF NOT EXISTS idx_users_telegram_username 
  ON users(telegram_username);
CREATE INDEX IF NOT EXISTS idx_users_telegram_chat_id 
  ON users(telegram_chat_id);

-- ============================================
-- 4. ENABLE ROW LEVEL SECURITY
-- ============================================

ALTER TABLE telegram_provider_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE telegram_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE telegram_notification_settings ENABLE ROW LEVEL SECURITY;

-- ============================================
-- 5. CREATE RLS POLICIES
-- ============================================

-- Telegram Provider Settings Policies (Admin Only)
DO $$ BEGIN
  CREATE POLICY "telegram_provider_settings_select_admin" ON telegram_provider_settings
    FOR SELECT USING (
      EXISTS (
        SELECT 1 FROM users
        WHERE users.id::text = auth.uid()::text
        AND users.role IN ('admin', 'superadmin')
      )
    );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY "telegram_provider_settings_all_admin" ON telegram_provider_settings
    FOR ALL USING (
      EXISTS (
        SELECT 1 FROM users
        WHERE users.id::text = auth.uid()::text
        AND users.role IN ('admin', 'superadmin')
      )
    );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Telegram Logs Policies (Users see own logs, admins see all)
DO $$ BEGIN
  CREATE POLICY "telegram_logs_select_own_or_admin" ON telegram_logs
    FOR SELECT USING (
      user_id::text = auth.uid()::text OR
      EXISTS (
        SELECT 1 FROM users
        WHERE users.id::text = auth.uid()::text
        AND users.role IN ('admin', 'superadmin')
      )
    );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Telegram Notification Settings Policies (Users manage their own)
DO $$ BEGIN
  CREATE POLICY "telegram_notification_settings_select_own" ON telegram_notification_settings
    FOR SELECT USING (user_id::text = auth.uid()::text);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY "telegram_notification_settings_insert_own" ON telegram_notification_settings
    FOR INSERT WITH CHECK (user_id::text = auth.uid()::text);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY "telegram_notification_settings_update_own" ON telegram_notification_settings
    FOR UPDATE USING (user_id::text = auth.uid()::text);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY "telegram_notification_settings_delete_own" ON telegram_notification_settings
    FOR DELETE USING (user_id::text = auth.uid()::text);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ============================================
-- 6. INSERT DEFAULT SETTINGS (IF NOT EXISTS)
-- ============================================

-- Insert default Telegram provider settings if table is empty
INSERT INTO telegram_provider_settings (
  bot_token,
  bot_username,
  webhook_url,
  is_active,
  max_retries,
  retry_delay_seconds,
  rate_limit_per_minute
)
SELECT 
  NULL, -- Will be set via admin panel
  NULL,
  NULL,
  0, -- Inactive by default until configured
  3,
  30,
  30
WHERE NOT EXISTS (SELECT 1 FROM telegram_provider_settings LIMIT 1);

-- ============================================
-- 7. GRANT PERMISSIONS
-- ============================================

-- Grant access to authenticated users
GRANT SELECT ON telegram_provider_settings TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON telegram_logs TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON telegram_notification_settings TO authenticated;

-- Grant sequence usage
GRANT USAGE, SELECT ON SEQUENCE telegram_provider_settings_id_seq TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE telegram_logs_id_seq TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE telegram_notification_settings_id_seq TO authenticated;

-- ============================================
-- 8. VERIFICATION QUERIES
-- ============================================

-- Check if tables exist
SELECT 
  'telegram_provider_settings' as table_name,
  COUNT(*) as row_count
FROM telegram_provider_settings
UNION ALL
SELECT 
  'telegram_logs',
  COUNT(*)
FROM telegram_logs
UNION ALL
SELECT 
  'telegram_notification_settings',
  COUNT(*)
FROM telegram_notification_settings;

-- Check if user columns exist
SELECT 
  column_name,
  data_type,
  is_nullable
FROM information_schema.columns
WHERE table_name = 'users'
  AND column_name IN ('telegram_user_id', 'telegram_username', 'telegram_chat_id', 'telegram_notifications_enabled')
ORDER BY ordinal_position;

-- Check RLS policies
SELECT 
  schemaname,
  tablename,
  policyname,
  permissive,
  roles,
  cmd,
  qual
FROM pg_policies
WHERE tablename IN ('telegram_provider_settings', 'telegram_logs', 'telegram_notification_settings')
ORDER BY tablename, policyname;

-- ============================================
-- SETUP COMPLETE!
-- ============================================
-- Next steps:
-- 1. Go to Admin Panel > Settings > Telegram
-- 2. Enter your Bot Token (from @BotFather)
-- 3. Set Webhook URL: https://your-api.your-subdomain.workers.dev/api/telegram/webhook
--    Pass secret_token=<TELEGRAM_WEBHOOK_SECRET> to setWebhook; the Worker rejects updates without it.
-- 4. Enable Telegram integration
-- 5. Test with /start command in Telegram
-- ============================================

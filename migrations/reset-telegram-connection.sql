-- ============================================
-- RESET TELEGRAM CONNECTION FOR TESTING
-- ============================================
-- This script resets Telegram connection data for a specific user or all users
-- Use this when you want to test Telegram connection with a fresh account

-- ============================================
-- OPTION 1: Reset for SPECIFIC USER (by email)
-- ============================================
-- Replace 'user@example.com' with the actual user email

UPDATE users
SET 
  telegram_user_id = NULL,
  telegram_chat_id = NULL,
  telegram_username = NULL,
  updated_at = NOW()
WHERE email = 'admin@example.com';  -- Change this to your test user email

-- Verify the reset
SELECT 
  id,
  username,
  email,
  telegram_user_id,
  telegram_chat_id,
  telegram_username,
  updated_at
FROM users
WHERE email = 'admin@example.com';  -- Change this to your test user email


-- ============================================
-- OPTION 2: Reset for SPECIFIC USER (by username)
-- ============================================
-- Replace 'admin' with the actual username

-- UPDATE users
-- SET 
--   telegram_user_id = NULL,
--   telegram_chat_id = NULL,
--   telegram_username = NULL,
--   updated_at = NOW()
-- WHERE username = 'admin';  -- Change this to your test username

-- -- Verify the reset
-- SELECT 
--   id,
--   username,
--   email,
--   telegram_user_id,
--   telegram_chat_id,
--   telegram_username
-- FROM users
-- WHERE username = 'admin';


-- ============================================
-- OPTION 3: Reset for ALL USERS (use with caution!)
-- ============================================
-- Uncomment the lines below if you want to reset ALL users

-- UPDATE users
-- SET 
--   telegram_user_id = NULL,
--   telegram_chat_id = NULL,
--   telegram_username = NULL,
--   updated_at = NOW();

-- -- Verify all users are reset
-- SELECT 
--   id,
--   username,
--   email,
--   telegram_user_id,
--   telegram_chat_id,
--   telegram_username
-- FROM users
-- ORDER BY username;


-- ============================================
-- OPTION 4: View all users with Telegram connected
-- ============================================
-- Use this to see which users have Telegram connected

SELECT 
  id,
  username,
  email,
  telegram_user_id,
  telegram_chat_id,
  telegram_username,
  telegram_notifications_enabled,
  updated_at
FROM users
WHERE telegram_user_id IS NOT NULL
ORDER BY updated_at DESC;


-- ============================================
-- OPTION 5: Reset Telegram logs (optional)
-- ============================================
-- Use this if you want to clean up old test messages

-- Delete logs older than 7 days
-- DELETE FROM telegram_logs
-- WHERE sent_at < NOW() - INTERVAL '7 days';

-- Or delete ALL logs (use with caution!)
-- DELETE FROM telegram_logs;

-- Verify logs
-- SELECT 
--   id,
--   telegram_user_id,
--   telegram_chat_id,
--   message_type,
--   status,
--   sent_at
-- FROM telegram_logs
-- ORDER BY sent_at DESC
-- LIMIT 10;


-- ============================================
-- QUICK REFERENCE
-- ============================================
-- After running this script:
-- 1. User's telegram_user_id will be NULL
-- 2. User's telegram_chat_id will be NULL
-- 3. User's telegram_username will be NULL
-- 4. User can now connect a NEW Telegram account
-- 5. Go to Settings → Telegram → My Settings
-- 6. Click "Connect to Telegram"
-- 7. Click START in Telegram bot
-- 8. Fields will auto-fill with new Telegram account data

-- ============================================
-- QUICK RESET FOR TESTING - ADMIN USER
-- ============================================
-- Run this in Supabase SQL Editor to reset admin's Telegram connection

-- Reset admin user's Telegram connection
UPDATE users
SET 
  telegram_user_id = NULL,
  telegram_chat_id = NULL,
  telegram_username = NULL,
  updated_at = NOW()
WHERE email = 'admin@example.com';

-- Verify the reset worked
SELECT 
  id,
  username,
  email,
  telegram_user_id AS user_id,
  telegram_chat_id AS chat_id,
  telegram_username AS tg_username,
  telegram_notifications_enabled AS notif_enabled,
  updated_at
FROM users
WHERE email = 'admin@example.com';

-- Expected result: user_id, chat_id, tg_username should all be NULL
-- Now you can test with a fresh Telegram account!

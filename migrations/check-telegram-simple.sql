-- Quick Telegram Bot Configuration Check
-- Run this in Supabase SQL Editor

-- 1. Check bot settings
SELECT 
  'BOT SETTINGS' as check_type,
  bot_username,
  CASE 
    WHEN bot_token IS NOT NULL THEN 'SET (***' || RIGHT(bot_token, 4) || ')'
    ELSE 'NOT SET'
  END as bot_token_status,
  webhook_url,
  is_active,
  created_at,
  updated_at
FROM telegram_provider_settings
LIMIT 1;

-- 2. Check connected users
SELECT 
  'CONNECTED USERS' as check_type,
  COUNT(*) as total_connected
FROM users
WHERE telegram_user_id IS NOT NULL;

-- 3. List recent connected users
SELECT 
  'USER DETAILS' as check_type,
  id,
  username,
  email,
  telegram_username,
  telegram_user_id,
  telegram_chat_id,
  updated_at
FROM users
WHERE telegram_user_id IS NOT NULL
ORDER BY updated_at DESC
LIMIT 5;

-- 4. Check recent telegram logs
SELECT 
  'RECENT LOGS' as check_type,
  user_id,
  message_type,
  message_text,
  sent_at,
  status
FROM telegram_logs
ORDER BY sent_at DESC
LIMIT 10;

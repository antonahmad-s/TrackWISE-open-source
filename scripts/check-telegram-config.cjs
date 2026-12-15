// Check Telegram Configuration in Database
const { createClient } = require('@supabase/supabase-js');

// Load environment variables
require('dotenv').config();

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('❌ Missing Supabase credentials in .env file');
  console.error('   Required: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

async function checkTelegramConfig() {
  console.log('🔍 Checking Telegram Configuration in Database\n');
  console.log('='.repeat(60));
  
  try {
    // 1. Check telegram_provider_settings
    console.log('\n📋 1. Telegram Provider Settings:');
    const { data: settings, error: settingsError } = await supabase
      .from('telegram_provider_settings')
      .select('*');
    
    if (settingsError) {
      console.log(`   ❌ Error: ${settingsError.message}`);
    } else if (!settings || settings.length === 0) {
      console.log('   ❌ No Telegram settings found');
      console.log('   🔧 Please configure Telegram in Settings page');
    } else {
      const setting = settings[0];
      console.log(`   ✅ Configuration found`);
      console.log(`   🆔 ID: ${setting.id}`);
      console.log(`   🤖 Bot Token: ${setting.bot_token ? '***' + setting.bot_token.slice(-10) : 'NOT SET'}`);
      console.log(`   🌐 Webhook URL: ${setting.webhook_url || 'NOT SET'}`);
      console.log(`   🔔 Webhook Secret: ${setting.webhook_secret ? '***' + setting.webhook_secret.slice(-5) : 'NOT SET'}`);
      console.log(`   📊 Active: ${setting.is_active ? '✅ Yes' : '❌ No'}`);
      console.log(`   🕐 Updated: ${new Date(setting.updated_at).toLocaleString()}`);
      
      // Save token for webhook check
      if (setting.bot_token) {
        process.env.TELEGRAM_BOT_TOKEN = setting.bot_token;
      }
    }
    
    // 2. Check users with Telegram
    console.log('\n👥 2. Users with Telegram Connected:');
    const { data: users, error: usersError } = await supabase
      .from('users')
      .select('id, username, telegram_username, telegram_user_id, telegram_chat_id, telegram_notifications_enabled')
      .or('telegram_username.not.is.null,telegram_user_id.not.is.null,telegram_chat_id.not.is.null');
    
    if (usersError) {
      console.log(`   ❌ Error: ${usersError.message}`);
    } else if (!users || users.length === 0) {
      console.log('   📭 No users connected to Telegram yet');
    } else {
      console.log(`   ✅ ${users.length} user(s) connected:`);
      users.forEach((user, i) => {
        console.log(`\n   ${i + 1}. ${user.username}`);
        console.log(`      📝 Telegram Username: ${user.telegram_username || 'Not set'}`);
        console.log(`      🆔 User ID: ${user.telegram_user_id || 'Not set'}`);
        console.log(`      💬 Chat ID: ${user.telegram_chat_id || 'Not set'}`);
        console.log(`      🔔 Notifications: ${user.telegram_notifications_enabled ? '✅ Enabled' : '❌ Disabled'}`);
      });
    }
    
    // 3. Check telegram_logs
    console.log('\n📜 3. Recent Telegram Logs (last 10):');
    const { data: logs, error: logsError } = await supabase
      .from('telegram_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(10);
    
    if (logsError) {
      console.log(`   ❌ Error: ${logsError.message}`);
    } else if (!logs || logs.length === 0) {
      console.log('   📭 No logs yet');
    } else {
      console.log(`   ✅ ${logs.length} log(s) found:`);
      logs.forEach((log, i) => {
        const date = new Date(log.created_at).toLocaleString();
        const status = log.status === 'sent' ? '✅' : '❌';
        console.log(`\n   ${i + 1}. [${date}] ${status} ${log.status.toUpperCase()}`);
        console.log(`      💬 Chat ID: ${log.telegram_chat_id}`);
        console.log(`      📝 Type: ${log.message_type}`);
        console.log(`      📄 Message: ${log.message_text?.substring(0, 50)}...`);
        if (log.error_message) {
          console.log(`      ⚠️  Error: ${log.error_message}`);
        }
      });
    }
    
    // 4. Check telegram_notification_settings
    console.log('\n⚙️  4. Notification Settings:');
    const { data: notifSettings, error: notifError } = await supabase
      .from('telegram_notification_settings')
      .select('*');
    
    if (notifError) {
      console.log(`   ❌ Error: ${notifError.message}`);
    } else if (!notifSettings || notifSettings.length === 0) {
      console.log('   📭 No notification settings configured');
    } else {
      console.log(`   ✅ ${notifSettings.length} setting(s) configured:`);
      notifSettings.forEach((setting, i) => {
        console.log(`\n   ${i + 1}. User ID: ${setting.user_id}`);
        console.log(`      📱 Telegram: ${setting.telegram_enabled ? '✅' : '❌'}`);
        console.log(`      🐛 New Bug: ${setting.notify_new_bug ? '✅' : '❌'}`);
        console.log(`      🔄 Status Change: ${setting.notify_status_change ? '✅' : '❌'}`);
        console.log(`      👤 Assignment: ${setting.notify_assignment ? '✅' : '❌'}`);
        console.log(`      💬 Comment: ${setting.notify_comment ? '✅' : '❌'}`);
      });
    }
    
    console.log('\n' + '='.repeat(60));
    console.log('\n✅ Database check complete!\n');
    
    // Check if we have bot token to check webhook
    if (process.env.TELEGRAM_BOT_TOKEN) {
      console.log('🔄 Now checking webhook status...\n');
      require('./check-telegram-webhook.js');
    } else {
      console.log('⚠️  Bot token not found. Cannot check webhook status.');
      console.log('   Please configure Telegram in Settings page first.\n');
    }
    
  } catch (error) {
    console.error('\n❌ Error:', error.message);
    console.error(error);
  }
}

checkTelegramConfig();

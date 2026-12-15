/**
 * Direct Telegram Bot Checker (No Supabase Client)
 * Uses native https module to avoid fetch issues
 */

require('dotenv').config();
const https = require('https');

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error('❌ Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env');
  process.exit(1);
}

// Helper function to make HTTPS requests
function httpsRequest(url, options = {}) {
  return new Promise((resolve, reject) => {
    const urlObj = new URL(url);

    const reqOptions = {
      hostname: urlObj.hostname,
      port: urlObj.port || 443,
      path: urlObj.pathname + urlObj.search,
      method: options.method || 'GET',
      headers: options.headers || {},
    };

    const req = https.request(reqOptions, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch (e) {
          resolve(data);
        }
      });
    });

    req.on('error', reject);

    if (options.body) {
      req.write(JSON.stringify(options.body));
    }

    req.end();
  });
}

async function checkTelegramBot() {
  console.log('🔍 Checking Telegram Bot Configuration (Direct HTTPS)...\n');

  try {
    // 1. Check bot settings from Supabase
    console.log('📋 Step 1: Fetching bot settings from database...');

    const apiUrl = `${SUPABASE_URL}/rest/v1/telegram_provider_settings`;
    const params = new URLSearchParams({ select: '*', limit: '1' });

    const settings = await httpsRequest(`${apiUrl}?${params}`, {
      method: 'GET',
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${SUPABASE_KEY}`,
        'Content-Type': 'application/json',
        Prefer: 'return=representation',
      },
    });

    if (!settings || settings.length === 0) {
      console.error('❌ No telegram_provider_settings found in database');
      console.log(
        '\n💡 Solution: Configure Telegram bot in Settings > Telegram Notifications'
      );
      return;
    }

    const botSettings = settings[0];
    console.log('✅ Bot settings found:');
    console.log(`   - Bot Username: ${botSettings.bot_username || 'NOT SET'}`);
    console.log(
      `   - Bot Token: ${
        botSettings.bot_token
          ? '***' + botSettings.bot_token.slice(-10)
          : 'NOT SET'
      }`
    );
    console.log(`   - Active: ${botSettings.is_active ? 'Yes' : 'No'}`);
    console.log(`   - Webhook URL: ${botSettings.webhook_url || 'Not set'}`);

    if (!botSettings.bot_token) {
      console.error('\n❌ Bot token is empty!');
      console.log(
        '💡 Solution: Set bot_token in Settings > Telegram Notifications'
      );
      return;
    }

    if (!botSettings.is_active) {
      console.warn('\n⚠️ Bot is not active!');
      console.log(
        '💡 Solution: Enable bot in Settings > Telegram Notifications'
      );
    }

    // 2. Check webhook status via Telegram API
    console.log('\n📋 Step 2: Checking webhook status...');
    const botToken = botSettings.bot_token;

    const webhookInfo = await httpsRequest(
      `https://api.telegram.org/bot${botToken}/getWebhookInfo`
    );

    if (!webhookInfo.ok) {
      console.error('❌ Failed to get webhook info:', webhookInfo.description);
      console.log('💡 This might mean the bot token is invalid');
      return;
    }

    const webhook = webhookInfo.result;
    console.log('✅ Webhook info retrieved:');
    console.log(`   - URL: ${webhook.url || 'NOT SET (Polling mode)'}`);
    console.log(
      `   - Has Custom Certificate: ${
        webhook.has_custom_certificate ? 'Yes' : 'No'
      }`
    );
    console.log(`   - Pending Updates: ${webhook.pending_update_count}`);
    console.log(`   - Max Connections: ${webhook.max_connections || 40}`);

    if (webhook.last_error_date) {
      console.warn('\n⚠️ Last webhook error:');
      console.warn(
        `   - Date: ${new Date(webhook.last_error_date * 1000).toISOString()}`
      );
      console.warn(`   - Message: ${webhook.last_error_message}`);
    }

    if (!webhook.url) {
      console.warn('\n⚠️ No webhook URL set! Bot is in polling mode.');
      console.log(
        '💡 Solution: Set webhook URL in Settings > Telegram Notifications'
      );
    }

    // 3. Check bot info
    console.log('\n📋 Step 3: Verifying bot info...');

    const botInfo = await httpsRequest(
      `https://api.telegram.org/bot${botToken}/getMe`
    );

    if (!botInfo.ok) {
      console.error('❌ Failed to get bot info:', botInfo.description);
      return;
    }

    const bot = botInfo.result;
    console.log('✅ Bot verified:');
    console.log(`   - ID: ${bot.id}`);
    console.log(`   - Username: @${bot.username}`);
    console.log(`   - Name: ${bot.first_name}`);
    console.log(`   - Can Join Groups: ${bot.can_join_groups ? 'Yes' : 'No'}`);
    console.log(
      `   - Can Read All Group Messages: ${
        bot.can_read_all_group_messages ? 'Yes' : 'No'
      }`
    );
    console.log(
      `   - Supports Inline Queries: ${
        bot.supports_inline_queries ? 'Yes' : 'No'
      }`
    );

    // 4. Check connected users
    console.log('\n📋 Step 4: Checking connected users...');

    const usersUrl = `${SUPABASE_URL}/rest/v1/users`;
    const usersParams = new URLSearchParams({
      select:
        'id,username,email,telegram_username,telegram_user_id,telegram_chat_id,updated_at',
      telegram_user_id: 'not.is.null',
      order: 'updated_at.desc',
      limit: '10',
    });

    const connectedUsers = await httpsRequest(`${usersUrl}?${usersParams}`, {
      method: 'GET',
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${SUPABASE_KEY}`,
        'Content-Type': 'application/json',
      },
    });

    if (connectedUsers && connectedUsers.length > 0) {
      console.log(`✅ Found ${connectedUsers.length} connected users:`);
      connectedUsers.forEach((user, i) => {
        console.log(`\n   User ${i + 1}:`);
        console.log(`   - Email: ${user.email}`);
        console.log(`   - Username: ${user.username}`);
        console.log(
          `   - Telegram Username: ${user.telegram_username || 'Not set'}`
        );
        console.log(`   - Telegram User ID: ${user.telegram_user_id}`);
        console.log(`   - Telegram Chat ID: ${user.telegram_chat_id}`);
        console.log(`   - Last Updated: ${user.updated_at}`);
      });
    } else {
      console.log('⚠️ No users connected to Telegram yet');
    }

    console.log('\n✅ Telegram bot check complete!');
  } catch (error) {
    console.error('\n❌ Error during check:', error.message);
    console.error('Stack:', error.stack);
  }
}

checkTelegramBot();

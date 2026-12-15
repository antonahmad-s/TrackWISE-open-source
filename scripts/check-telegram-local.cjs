/**
 * Check Telegram Bot Configuration - LOCAL DATABASE
 * Connects directly to local PostgreSQL
 */

require('dotenv').config();
const { Client } = require('pg');

// Parse DATABASE_URL
const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error('❌ DATABASE_URL not found in .env');
  process.exit(1);
}

console.log('🔍 Checking Telegram Bot Configuration (Local Database)...\n');

async function checkTelegramBot() {
  const client = new Client({ connectionString: DATABASE_URL });

  try {
    await client.connect();
    console.log('✅ Connected to local PostgreSQL\n');

    // 1. Check bot settings
    console.log('📋 Step 1: Fetching bot settings from database...');
    const settingsQuery = `
      SELECT 
        id,
        bot_username,
        CASE 
          WHEN bot_token IS NOT NULL THEN 'SET (***' || RIGHT(bot_token, 10) || ')'
          ELSE 'NOT SET'
        END as bot_token_display,
        bot_token,
        webhook_url,
        is_active,
        created_at,
        updated_at
      FROM telegram_provider_settings
      LIMIT 1
    `;

    const settingsResult = await client.query(settingsQuery);

    if (settingsResult.rows.length === 0) {
      console.error('❌ No telegram_provider_settings found in database');
      console.log(
        '\n💡 Solution: Configure Telegram bot in Settings > Telegram Notifications'
      );
      await client.end();
      return;
    }

    const settings = settingsResult.rows[0];
    console.log('✅ Bot settings found:');
    console.log(`   - Bot Username: ${settings.bot_username || 'NOT SET'}`);
    console.log(`   - Bot Token: ${settings.bot_token_display}`);
    console.log(`   - Active: ${settings.is_active ? 'Yes' : 'No'}`);
    console.log(`   - Webhook URL: ${settings.webhook_url || 'Not set'}`);
    console.log(`   - Created: ${settings.created_at}`);
    console.log(`   - Updated: ${settings.updated_at}`);

    if (!settings.bot_token) {
      console.error('\n❌ Bot token is empty!');
      console.log(
        '💡 Solution: Set bot_token in Settings > Telegram Notifications'
      );
      await client.end();
      return;
    }

    if (!settings.is_active) {
      console.warn('\n⚠️ Bot is not active!');
      console.log(
        '💡 Solution: Enable bot in Settings > Telegram Notifications'
      );
    }

    // 2. Check webhook via Telegram API
    console.log('\n📋 Step 2: Checking webhook status via Telegram API...');
    const botToken = settings.bot_token;
    const https = require('https');

    const webhookInfo = await new Promise((resolve, reject) => {
      https
        .get(
          `https://api.telegram.org/bot${botToken}/getWebhookInfo`,
          (res) => {
            let data = '';
            res.on('data', (chunk) => (data += chunk));
            res.on('end', () => resolve(JSON.parse(data)));
          }
        )
        .on('error', reject);
    });

    if (!webhookInfo.ok) {
      console.error('❌ Failed to get webhook info:', webhookInfo.description);
      console.log('💡 This might mean the bot token is invalid or expired');
    } else {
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
          '💡 For production, set webhook URL in Settings > Telegram Notifications'
        );
        console.log(
          `💡 Expected webhook URL format: https://your-worker-domain.workers.dev/webhook/telegram`
        );
      } else if (webhook.url !== settings.webhook_url) {
        console.warn('\n⚠️ Webhook URL mismatch!');
        console.warn(`   - Database: ${settings.webhook_url}`);
        console.warn(`   - Telegram: ${webhook.url}`);
      }
    }

    // 3. Check bot info
    console.log('\n📋 Step 3: Verifying bot info...');
    const botInfo = await new Promise((resolve, reject) => {
      https
        .get(`https://api.telegram.org/bot${botToken}/getMe`, (res) => {
          let data = '';
          res.on('data', (chunk) => (data += chunk));
          res.on('end', () => resolve(JSON.parse(data)));
        })
        .on('error', reject);
    });

    if (!botInfo.ok) {
      console.error('❌ Failed to get bot info:', botInfo.description);
      console.log(
        '💡 Bot token might be invalid. Get new token from @BotFather'
      );
    } else {
      const bot = botInfo.result;
      console.log('✅ Bot verified:');
      console.log(`   - ID: ${bot.id}`);
      console.log(`   - Username: @${bot.username}`);
      console.log(`   - Name: ${bot.first_name}`);
      console.log(
        `   - Can Join Groups: ${bot.can_join_groups ? 'Yes' : 'No'}`
      );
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

      if (settings.bot_username && settings.bot_username !== bot.username) {
        console.warn(`\n⚠️ Bot username mismatch!`);
        console.warn(`   - Database: @${settings.bot_username}`);
        console.warn(`   - Telegram: @${bot.username}`);
      }
    }

    // 4. Check connected users
    console.log('\n📋 Step 4: Checking connected users...');
    const usersQuery = `
      SELECT 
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
      LIMIT 10
    `;

    const usersResult = await client.query(usersQuery);

    if (usersResult.rows.length > 0) {
      console.log(`✅ Found ${usersResult.rows.length} connected users:`);
      usersResult.rows.forEach((user, i) => {
        console.log(`\n   User ${i + 1}:`);
        console.log(`   - Email: ${user.email}`);
        console.log(`   - Username: ${user.username}`);
        console.log(
          `   - Telegram Username: @${user.telegram_username || 'not-set'}`
        );
        console.log(`   - Telegram User ID: ${user.telegram_user_id}`);
        console.log(`   - Telegram Chat ID: ${user.telegram_chat_id}`);
        console.log(`   - Last Updated: ${user.updated_at}`);
      });
    } else {
      console.log('⚠️ No users connected to Telegram yet');
    }

    // 5. Check telegram logs
    console.log('\n📋 Step 5: Checking recent telegram logs...');
    const logsQuery = `
      SELECT 
        id,
        user_id,
        message_type,
        LEFT(message_text, 50) as message_preview,
        sent_at,
        status,
        error_message
      FROM telegram_logs
      ORDER BY sent_at DESC
      LIMIT 5
    `;

    const logsResult = await client.query(logsQuery);

    if (logsResult.rows.length > 0) {
      console.log(`✅ Found ${logsResult.rows.length} recent log entries:`);
      logsResult.rows.forEach((log, i) => {
        console.log(`\n   Log ${i + 1}:`);
        console.log(`   - User ID: ${log.user_id}`);
        console.log(`   - Type: ${log.message_type}`);
        console.log(`   - Message: ${log.message_preview}...`);
        console.log(`   - Sent: ${log.sent_at}`);
        console.log(`   - Status: ${log.status}`);
        if (log.error_message) {
          console.log(`   - Error: ${log.error_message}`);
        }
      });
    } else {
      console.log('ℹ️ No telegram logs found');
    }

    console.log('\n✅ Telegram bot check complete!');
    console.log('\n📝 Summary:');
    console.log(`   - Bot configured: ${settings.bot_token ? 'Yes' : 'No'}`);
    console.log(`   - Bot active: ${settings.is_active ? 'Yes' : 'No'}`);
    console.log(
      `   - Webhook configured: ${settings.webhook_url ? 'Yes' : 'No'}`
    );
    console.log(`   - Connected users: ${usersResult.rows.length}`);
    console.log(`   - Recent activity: ${logsResult.rows.length} logs`);

    await client.end();
  } catch (error) {
    console.error('\n❌ Error:', error.message);
    console.error('Stack:', error.stack);
    try {
      await client.end();
    } catch (e) {
      // ignore
    }
    process.exit(1);
  }
}

checkTelegramBot();

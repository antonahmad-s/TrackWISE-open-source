import { db } from '../db';
import {
  telegramProviderSettings,
  telegramLogs,
  users,
  telegramNotificationSettings,
} from '@shared/schema';
import { and, desc, eq } from 'drizzle-orm';
import { sql } from 'drizzle-orm';
import { logger } from '../lib/logger';
import {
  buildBugNotificationTemplate,
  bugActionsKeyboard,
  formatMyBugListItem,
  InlineKeyboardMarkup,
  myBugItemKeyboard,
  myBugsPaginationKeyboard,
  renderBugCard,
  TelegramBug,
  TelegramActors,
  TelegramEventExtras,
  TelegramEventType,
  escapeMarkdown,
} from './telegram.templates';
import {
  TelegramCommandRegistry,
  createTelegramCommandRegistry,
} from './telegram-commands';

export interface TelegramMessageData {
  telegram_user_id?: string;
  telegram_chat_id?: string;
  message: string;
  message_type?: TelegramEventType | 'test' | 'command' | 'welcome';
  user_id?: string;
  bug_id?: string | number;
  parse_mode?: 'Markdown' | 'MarkdownV2' | 'HTML';
  reply_markup?: InlineKeyboardMarkup;
  disable_web_page_preview?: boolean;
}

export interface TelegramWebhookUpdate {
  update_id: number;
  message?: {
    message_id: number;
    from: {
      id: number;
      is_bot: boolean;
      first_name?: string;
      last_name?: string;
      username?: string;
    };
    chat: {
      id: number;
      type: string;
    };
    date: number;
    text?: string;
  };
  callback_query?: {
    id: string;
    from: {
      id: number;
      is_bot: boolean;
      first_name?: string;
      last_name?: string;
      username?: string;
    };
    message?: {
      message_id: number;
      chat: {
        id: number;
        type: string;
      };
    };
    data?: string;
  };
}

type TelegramCommandMessage = NonNullable<TelegramWebhookUpdate['message']>;
type TelegramCallbackQuery = NonNullable<
  TelegramWebhookUpdate['callback_query']
>;

export type TelegramUpdate = TelegramWebhookUpdate;
export type TelegramMessage = TelegramCommandMessage;
export type TelegramCallbackQueryType = TelegramCallbackQuery;

type MinimalUser = {
  id: string;
  username: string | null;
  telegramUserId: string | null;
  telegramChatId: string | null;
  telegramNotificationsEnabled: number | null;
};

type NotificationSettingsRow = {
  bugAssigned: number;
  bugStatusChanged: number;
  bugCommented: number;
  bugCreated: number;
  bugUpdated: number;
  telegramEnabled: number;
};

type LogFilters = {
  limit?: number;
  offset?: number;
  status?: string;
  message_type?: string;
  user_id?: string;
};

type SendMessageLog = {
  telegram_user_id?: string | null;
  telegram_chat_id?: string | null;
  user_id?: string;
  message_type: string;
  message_text: string;
  status: 'sent' | 'failed';
  message_id?: string;
  error_message?: string;
  retry_count?: number;
  sent_at?: Date;
};

export class TelegramService {
  private botToken: string | null = null;
  private botUsername: string | null = null;
  private isActive = false;
  private maxRetries = 3;
  private retryDelay = 30;
  private rateLimit = 30;
  private webhookSecret: string | null =
    process.env.TELEGRAM_WEBHOOK_SECRET || null;

  // 🚦 SECURITY: Per-user rate limiting
  private userRateLimits = new Map<
    string,
    { count: number; resetAt: number; violations: number }
  >();

  // 🔒 SECURITY: Duplicate webhook update detection
  private processingUpdates = new Set<number>();

  // 🎯 ENHANCEMENT: Command registry for scalable command handling
  private commandRegistry: TelegramCommandRegistry | null = null;

  constructor() {
    this.loadSettings().catch((error) => {
      logger.error('Failed to load Telegram settings:', error);
    });

    // Initialize command registry
    this.commandRegistry = createTelegramCommandRegistry(this);

    // Cleanup old rate limit entries every 5 minutes
    setInterval(() => {
      const now = Date.now();
      // Fix: Use Array.from for iteration compatibility
      for (const [chatId, limit] of Array.from(this.userRateLimits.entries())) {
        if (now > limit.resetAt + 300000) {
          // 5 minutes after reset
          this.userRateLimits.delete(chatId);
        }
      }
    }, 300000);
  }

  // 🔒 SECURITY: Input validation methods
  private validateBugId(bugId: string): boolean {
    return (
      /^\d+$/.test(bugId) &&
      parseInt(bugId, 10) > 0 &&
      parseInt(bugId, 10) < 9999999
    );
  }

  private validatePageNumber(page: string): boolean {
    return (
      /^\d+$/.test(page) && parseInt(page, 10) > 0 && parseInt(page, 10) < 10000
    );
  }

  private validateToken(token: string): boolean {
    // Token must be 10-100 chars, alphanumeric + underscore/hyphen only
    return (
      token.length >= 10 &&
      token.length <= 100 &&
      /^[a-zA-Z0-9_-]+$/.test(token)
    );
  }

  // 🚦 SECURITY: Rate limiting check
  private checkUserRateLimit(chatId: string): {
    allowed: boolean;
    message?: string;
  } {
    const now = Date.now();
    const limit = this.userRateLimits.get(chatId);

    // Reset counter after 1 minute
    if (!limit || now > limit.resetAt) {
      this.userRateLimits.set(chatId, {
        count: 1,
        resetAt: now + 60000,
        violations: limit?.violations || 0,
      });
      return { allowed: true };
    }

    // Check if user exceeded limit
    if (limit.count >= this.rateLimit) {
      limit.violations++;

      // Escalating penalties for repeat offenders
      const penaltyMinutes = Math.min(limit.violations * 5, 60);
      limit.resetAt = now + penaltyMinutes * 60000;

      logger.warn('Rate limit exceeded', {
        chatId,
        violations: limit.violations,
        penaltyMinutes,
      });

      return {
        allowed: false,
        message: `⚠️ Rate limit exceeded. Please try again in ${penaltyMinutes} minute${
          penaltyMinutes > 1 ? 's' : ''
        }.`,
      };
    }

    limit.count++;
    return { allowed: true };
  }

  private async loadSettings() {
    try {
      const settings = await db
        .select()
        .from(telegramProviderSettings)
        .limit(1);
      if (!settings.length) {
        return;
      }

      const item = settings[0];
      this.botToken = item.botToken || null;
      this.botUsername = item.botUsername || null;
      this.isActive = item.isActive === 1;
      this.maxRetries = item.maxRetries ?? 3;
      this.retryDelay = item.retryDelaySeconds ?? 30;
      this.rateLimit = item.rateLimitPerMinute ?? 30;

      logger.info('Telegram settings loaded', {
        hasToken: Boolean(this.botToken),
        isActive: this.isActive,
        botUsername: this.botUsername,
      });
    } catch (error) {
      logger.error('Failed to load Telegram settings:', error);
    }
  }

  async reloadSettings() {
    await this.loadSettings();
  }

  async updateSettings(settings: {
    bot_token?: string;
    bot_username?: string;
    webhook_url?: string;
    is_active?: boolean;
    max_retries?: number;
    retry_delay_seconds?: number;
    rate_limit_per_minute?: number;
    updated_by?: string;
    webhook_secret?: string;
  }) {
    try {
      const now = new Date();
      const updateData: Partial<typeof telegramProviderSettings.$inferInsert> =
        {
          updatedAt: now,
        };

      if (settings.bot_token !== undefined)
        updateData.botToken = settings.bot_token;
      if (settings.bot_username !== undefined)
        updateData.botUsername = settings.bot_username;
      if (settings.webhook_url !== undefined)
        updateData.webhookUrl = settings.webhook_url;
      if (settings.is_active !== undefined)
        updateData.isActive = settings.is_active ? 1 : 0;
      if (settings.max_retries !== undefined)
        updateData.maxRetries = settings.max_retries;
      if (settings.retry_delay_seconds !== undefined)
        updateData.retryDelaySeconds = settings.retry_delay_seconds;
      if (settings.rate_limit_per_minute !== undefined)
        updateData.rateLimitPerMinute = settings.rate_limit_per_minute;
      if (settings.updated_by) updateData.updatedBy = settings.updated_by;

      const existing = await db
        .select()
        .from(telegramProviderSettings)
        .limit(1);
      let saved;
      if (existing.length) {
        saved = await db
          .update(telegramProviderSettings)
          .set(updateData)
          .where(eq(telegramProviderSettings.id, existing[0].id))
          .returning();
      } else {
        saved = await db
          .insert(telegramProviderSettings)
          .values(updateData)
          .returning();
      }

      if (settings.webhook_secret !== undefined) {
        this.webhookSecret = settings.webhook_secret || null;
      }

      await this.reloadSettings();

      if (settings.webhook_url && this.botToken) {
        await this.setWebhook(
          settings.webhook_url,
          this.webhookSecret || undefined
        );
      }

      return saved[0] || null;
    } catch (error) {
      logger.error('Failed to update Telegram settings:', error);
      throw error;
    }
  }

  async getSettings() {
    const settings = await db.select().from(telegramProviderSettings).limit(1);
    return settings[0] || null;
  }

  async getUserSettings(userId: string) {
    const rows = await db
      .select({
        telegram_user_id: users.telegramUserId,
        telegram_username: users.telegramUsername,
        telegram_chat_id: users.telegramChatId,
        telegram_notifications_enabled: users.telegramNotificationsEnabled,
      })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (!rows.length) {
      return {
        telegram_user_id: null,
        telegram_username: null,
        telegram_chat_id: null,
        telegram_notifications_enabled: 1,
      };
    }

    return rows[0];
  }

  async updateUserSettings(
    userId: string,
    settings: {
      telegram_user_id?: string | null;
      telegram_username?: string | null;
      telegram_chat_id?: string | null;
      telegram_notifications_enabled?: boolean;
    }
  ) {
    const updateData: Partial<typeof users.$inferInsert> = {};

    if (settings.telegram_user_id !== undefined)
      updateData.telegramUserId = settings.telegram_user_id;
    if (settings.telegram_username !== undefined)
      updateData.telegramUsername = settings.telegram_username;
    if (settings.telegram_chat_id !== undefined)
      updateData.telegramChatId = settings.telegram_chat_id;
    if (settings.telegram_notifications_enabled !== undefined)
      updateData.telegramNotificationsEnabled =
        settings.telegram_notifications_enabled ? 1 : 0;

    updateData.updatedAt = new Date();

    const result = await db
      .update(users)
      .set(updateData)
      .where(eq(users.id, userId))
      .returning({
        telegram_user_id: users.telegramUserId,
        telegram_username: users.telegramUsername,
        telegram_chat_id: users.telegramChatId,
        telegram_notifications_enabled: users.telegramNotificationsEnabled,
      });

    return result[0] || null;
  }

  async getUserNotificationSettings(
    userId: string
  ): Promise<NotificationSettingsRow> {
    const rows = await db
      .select({
        bugAssigned: telegramNotificationSettings.bugAssigned,
        bugStatusChanged: telegramNotificationSettings.bugStatusChanged,
        bugCommented: telegramNotificationSettings.bugCommented,
        bugCreated: telegramNotificationSettings.bugCreated,
        bugUpdated: telegramNotificationSettings.bugUpdated,
        telegramEnabled: telegramNotificationSettings.telegramEnabled,
      })
      .from(telegramNotificationSettings)
      .where(eq(telegramNotificationSettings.userId, userId))
      .limit(1);

    if (!rows.length) {
      return {
        bugAssigned: 1,
        bugStatusChanged: 1,
        bugCommented: 1,
        bugCreated: 0,
        bugUpdated: 0,
        telegramEnabled: 1,
      };
    }

    return rows[0];
  }

  async updateUserNotificationSettings(
    userId: string,
    settings: Partial<NotificationSettingsRow>
  ) {
    const updateData: Partial<
      typeof telegramNotificationSettings.$inferInsert
    > = {
      updatedAt: new Date(),
    };

    if (settings.bugAssigned !== undefined)
      updateData.bugAssigned = settings.bugAssigned ? 1 : 0;
    if (settings.bugStatusChanged !== undefined)
      updateData.bugStatusChanged = settings.bugStatusChanged ? 1 : 0;
    if (settings.bugCommented !== undefined)
      updateData.bugCommented = settings.bugCommented ? 1 : 0;
    if (settings.bugCreated !== undefined)
      updateData.bugCreated = settings.bugCreated ? 1 : 0;
    if (settings.bugUpdated !== undefined)
      updateData.bugUpdated = settings.bugUpdated ? 1 : 0;
    if (settings.telegramEnabled !== undefined)
      updateData.telegramEnabled = settings.telegramEnabled ? 1 : 0;

    const existing = await db
      .select({ id: telegramNotificationSettings.id })
      .from(telegramNotificationSettings)
      .where(eq(telegramNotificationSettings.userId, userId))
      .limit(1);

    if (existing.length) {
      const result = await db
        .update(telegramNotificationSettings)
        .set(updateData)
        .where(eq(telegramNotificationSettings.id, existing[0].id))
        .returning({
          bugAssigned: telegramNotificationSettings.bugAssigned,
          bugStatusChanged: telegramNotificationSettings.bugStatusChanged,
          bugCommented: telegramNotificationSettings.bugCommented,
          bugCreated: telegramNotificationSettings.bugCreated,
          bugUpdated: telegramNotificationSettings.bugUpdated,
          telegramEnabled: telegramNotificationSettings.telegramEnabled,
        });

      return result[0];
    }

    const result = await db
      .insert(telegramNotificationSettings)
      .values({
        userId,
        bugAssigned: updateData.bugAssigned ?? 1,
        bugStatusChanged: updateData.bugStatusChanged ?? 1,
        bugCommented: updateData.bugCommented ?? 1,
        bugCreated: updateData.bugCreated ?? 0,
        bugUpdated: updateData.bugUpdated ?? 0,
        telegramEnabled: updateData.telegramEnabled ?? 1,
      })
      .returning({
        bugAssigned: telegramNotificationSettings.bugAssigned,
        bugStatusChanged: telegramNotificationSettings.bugStatusChanged,
        bugCommented: telegramNotificationSettings.bugCommented,
        bugCreated: telegramNotificationSettings.bugCreated,
        bugUpdated: telegramNotificationSettings.bugUpdated,
        telegramEnabled: telegramNotificationSettings.telegramEnabled,
      });

    return result[0];
  }

  private async makeTelegramApiCall(
    method: string,
    params: Record<string, any> = {}
  ) {
    if (!this.botToken) {
      throw new Error('Bot token not configured');
    }

    const url = `https://api.telegram.org/bot${this.botToken}/${method}`;
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(params),
    });

    const data = await response.json();
    if (!response.ok || !data.ok) {
      throw new Error(data?.description || `Telegram API error: ${method}`);
    }

    return data;
  }

  async setWebhook(webhookUrl: string, secretToken?: string) {
    const payload: Record<string, any> = {
      url: webhookUrl,
    };
    if (secretToken) {
      payload.secret_token = secretToken;
    }

    const data = await this.makeTelegramApiCall('setWebhook', payload);
    logger.info('Telegram webhook updated', {
      webhookUrl,
      ok: data.ok,
    });
    return data.ok;
  }

  async getWebhookInfo() {
    try {
      const data = await this.makeTelegramApiCall('getWebhookInfo');
      return data.result;
    } catch (error) {
      logger.error('Failed to get webhook info:', error);
      throw error;
    }
  }

  async sendMessage(data: TelegramMessageData): Promise<any> {
    if (!this.isActive) {
      throw new Error('Telegram integration is not active');
    }
    if (!this.botToken) {
      throw new Error('Bot token not configured');
    }

    const chatId = data.telegram_chat_id || data.telegram_user_id;
    if (!chatId) {
      throw new Error('No chat ID or user ID provided');
    }

    let attempt = 0;
    let lastError: any = null;

    while (attempt <= this.maxRetries) {
      try {
        const payload: Record<string, any> = {
          chat_id: chatId,
          text: data.message,
        };
        if (data.parse_mode) payload.parse_mode = data.parse_mode;
        if (typeof data.disable_web_page_preview === 'boolean')
          payload.disable_web_page_preview = data.disable_web_page_preview;
        if (data.reply_markup) payload.reply_markup = data.reply_markup;

        const response = await this.makeTelegramApiCall('sendMessage', payload);

        await this.logMessage({
          telegram_user_id: data.telegram_user_id,
          telegram_chat_id: data.telegram_chat_id,
          user_id: data.user_id,
          message_type: data.message_type || 'test',
          message_text: data.message,
          status: 'sent',
          message_id: response.result?.message_id
            ? String(response.result.message_id)
            : undefined,
          sent_at: new Date(),
        });

        logger.info('Telegram message sent', {
          chatId,
          messageType: data.message_type || 'test',
        });

        return response.result;
      } catch (error) {
        lastError = error;
        attempt += 1;
        logger.warn('Telegram send failed', {
          attempt,
          maxRetries: this.maxRetries,
          error,
        });

        if (attempt <= this.maxRetries) {
          await new Promise((resolve) =>
            setTimeout(resolve, this.retryDelay * 1000)
          );
        }
      }
    }

    await this.logMessage({
      telegram_user_id: data.telegram_user_id,
      telegram_chat_id: data.telegram_chat_id,
      user_id: data.user_id,
      message_type: data.message_type || 'test',
      message_text: data.message,
      status: 'failed',
      error_message: lastError?.message,
      retry_count: attempt - 1,
    });

    throw lastError;
  }

  private async logMessage(entry: SendMessageLog) {
    try {
      await db.insert(telegramLogs).values({
        telegramUserId: entry.telegram_user_id || null,
        telegramChatId: entry.telegram_chat_id || null,
        userId: entry.user_id,
        messageType: entry.message_type,
        messageText: entry.message_text,
        status: entry.status,
        messageId: entry.message_id,
        errorMessage: entry.error_message,
        retryCount: entry.retry_count ?? 0,
        sentAt: entry.sent_at,
      });
    } catch (error) {
      logger.error('Failed to log Telegram message:', error);
    }
  }

  async getLogs(filters: LogFilters) {
    const limit = Math.min(filters.limit ?? 50, 200);
    const offset = filters.offset ?? 0;

    const conditions: ReturnType<typeof eq>[] = [];
    if (filters.status)
      conditions.push(eq(telegramLogs.status, filters.status));
    if (filters.message_type)
      conditions.push(eq(telegramLogs.messageType, filters.message_type));
    if (filters.user_id)
      conditions.push(eq(telegramLogs.userId, filters.user_id));

    const whereClause = conditions.length ? and(...conditions) : undefined;

    let query = db
      .select()
      .from(telegramLogs)
      .orderBy(desc(telegramLogs.createdAt))
      .limit(limit)
      .offset(offset);
    if (whereClause) {
      query = query.where(whereClause);
    }
    const items = await query;

    let countQuery = db
      .select({ count: sql<number>`count(*)` })
      .from(telegramLogs);
    if (whereClause) {
      countQuery = countQuery.where(whereClause);
    }
    const totalResult = await countQuery;
    const total = totalResult[0]?.count ?? 0;

    return { items, total, limit, offset };
  }

  async getAnalytics() {
    const statusCounts = await db
      .select({
        status: telegramLogs.status,
        count: sql<number>`count(*)`,
      })
      .from(telegramLogs)
      .groupBy(telegramLogs.status);

    const typeCounts = await db
      .select({
        messageType: telegramLogs.messageType,
        count: sql<number>`count(*)`,
      })
      .from(telegramLogs)
      .groupBy(telegramLogs.messageType);

    const recentActivity = await db
      .select()
      .from(telegramLogs)
      .orderBy(desc(telegramLogs.createdAt))
      .limit(10);

    const totalMessagesResult = await db
      .select({ count: sql<number>`count(*)` })
      .from(telegramLogs);
    const totalMessages = totalMessagesResult[0]?.count ?? 0;
    const successfulMessages =
      statusCounts.find((item) => item.status === 'sent')?.count ?? 0;
    const successRate = totalMessages
      ? Number(((successfulMessages / totalMessages) * 100).toFixed(2))
      : 0;

    return {
      statusCounts: statusCounts.reduce<Record<string, number>>((acc, item) => {
        acc[item.status || 'unknown'] = item.count;
        return acc;
      }, {}),
      typeCounts: typeCounts.reduce<Record<string, number>>((acc, item) => {
        acc[item.messageType || 'unknown'] = item.count;
        return acc;
      }, {}),
      totalMessages,
      successfulMessages,
      successRate,
      recentActivity,
    };
  }

  async handleWebhook(update: TelegramWebhookUpdate) {
    try {
      logger.info('Received Telegram webhook update', update);

      // 🔒 SECURITY: Prevent duplicate processing
      if (this.processingUpdates.has(update.update_id)) {
        logger.warn('Duplicate webhook update ignored', {
          updateId: update.update_id,
        });
        return;
      }

      this.processingUpdates.add(update.update_id);

      try {
        if (update.callback_query) {
          await this.handleCallbackQuery(update.callback_query);
          return;
        }

        if (update.message?.text) {
          await this.handleIncomingMessage(update.message);
        }
      } finally {
        // Cleanup after processing (or after 1 minute)
        setTimeout(() => {
          this.processingUpdates.delete(update.update_id);
        }, 60000);
      }
    } catch (error) {
      logger.error('Failed to handle Telegram webhook:', error);
    }
  }

  private async handleIncomingMessage(message: TelegramCommandMessage) {
    const chatId = String(message.chat.id);
    const text = message.text?.trim();

    if (!text) {
      return;
    }

    if (text.startsWith('/')) {
      await this.handleCommand(chatId, message, text);
      return;
    }

    try {
      await this.sendUserMessage(
        chatId,
        'Gunakan /help untuk melihat daftar perintah.'
      );
    } catch (error) {
      logger.error('Failed to send default reply:', error);
    }
  }

  private async handleCommand(
    chatId: string,
    message: TelegramCommandMessage,
    rawText: string
  ) {
    const [commandPart, ...args] = rawText.split(/\s+/);
    const normalized = commandPart.toLowerCase();
    const command = normalized.includes('@')
      ? normalized.substring(0, normalized.indexOf('@'))
      : normalized;

    // 🚦 SECURITY: Rate limit check before processing
    const rateLimitCheck = this.checkUserRateLimit(chatId);
    if (!rateLimitCheck.allowed) {
      await this.sendUserMessage(chatId, rateLimitCheck.message!);
      return;
    }

    // 🎯 ENHANCEMENT: Use command registry for scalable handling
    if (this.commandRegistry) {
      await this.commandRegistry.execute(command, {
        chatId,
        message,
        args,
        service: this,
      });
    } else {
      // Fallback to direct handling if registry not initialized
      logger.warn('Command registry not initialized, using fallback handler');
      await this.handleCommandFallback(chatId, message, command, args);
    }
  }

  // Fallback command handler (legacy)
  private async handleCommandFallback(
    chatId: string,
    message: TelegramCommandMessage,
    command: string,
    args: string[]
  ) {
    try {
      switch (command) {
        case '/start':
        case '/connect':
          await this.handleStartConnectCommand(chatId, message);
          break;
        case '/help':
          await this.handleHelpCommand(chatId);
          break;
        case '/ping':
          await this.sendUserMessage(chatId, 'pong 🏓');
          break;
        case '/status':
          await this.handleStatusCommand(chatId);
          break;
        case '/subscribe':
          await this.handleSubscribeCommand(chatId, message, args);
          break;
        case '/unsubscribe':
          await this.handleUnsubscribeCommand(chatId, message);
          break;
        case '/mybugs':
          await this.sendMyBugsPage(chatId, 1);
          break;
        default:
          await this.sendUserMessage(
            chatId,
            '❓ Unknown command. Use /help to see available commands.'
          );
      }
    } catch (error) {
      logger.error(`Failed to handle command ${command}:`, error);
      await this.sendUserMessage(
        chatId,
        '❌ An error occurred while processing your command. Please try again.'
      );
    }
  }

  private async sendUserMessage(
    chatId: string,
    text: string,
    options: {
      parse_mode?: TelegramMessageData['parse_mode'];
      reply_markup?: InlineKeyboardMarkup;
      disable_web_page_preview?: boolean;
    } = {}
  ) {
    await this.sendMessage({
      telegram_chat_id: chatId,
      message: text,
      parse_mode: options.parse_mode,
      reply_markup: options.reply_markup,
      disable_web_page_preview: options.disable_web_page_preview,
      message_type: 'command',
    });
  }

  private async handleStartConnectCommand(
    chatId: string,
    message: TelegramCommandMessage
  ) {
    const username = message.from.username;
    if (!username) {
      await this.sendUserMessage(
        chatId,
        'Warning: Username Telegram belum diatur. Buka Settings -> Username lalu jalankan /start lagi.'
      );
      return;
    }

    const rows = await db
      .select({
        id: users.id,
        username: users.username,
      })
      .from(users)
      .where(eq(users.telegramUsername, username))
      .limit(1);

    if (!rows.length) {
      await this.sendUserMessage(
        chatId,
        `Username @${escapeMarkdown(
          username
        )} belum terdaftar. Hubungi admin atau gunakan /subscribe <token>.`,
        { parse_mode: 'Markdown' }
      );
      return;
    }

    await db
      .update(users)
      .set({
        telegramUserId: String(message.from.id),
        telegramChatId: chatId,
        telegramNotificationsEnabled: 1,
        updatedAt: new Date(),
      })
      .where(eq(users.id, rows[0].id));

    await this.sendUserMessage(
      chatId,
      `Selamat datang, ${escapeMarkdown(
        rows[0].username || username
      )}. Notifikasi Telegram aktif.`,
      { parse_mode: 'Markdown' }
    );

    logger.info('User connected via /start', {
      userId: rows[0].id,
      username: rows[0].username,
      telegramUserId: message.from.id,
      chatId,
    });
  }

  private async handleHelpCommand(chatId: string) {
    await this.sendUserMessage(
      chatId,
      '*Perintah:*\n/subscribe <token> - Hubungkan akun\n/unsubscribe - Putuskan koneksi Telegram\n/mybugs - Lihat daftar bug\n/status - Status server TrackWise\n/ping - Tes koneksi\n/help - Tampilkan bantuan',
      { parse_mode: 'Markdown', disable_web_page_preview: true }
    );
  }

  private async handleStatusCommand(chatId: string) {
    try {
      const data = await this.trackwiseFetch('/status');
      const statusLabel = data?.status ? String(data.status) : 'OK';
      await this.sendUserMessage(
        chatId,
        `TrackWise status: ${escapeMarkdown(statusLabel)}`,
        { parse_mode: 'Markdown' }
      );
    } catch (error) {
      logger.error('Failed to fetch status:', error);
      await this.sendUserMessage(chatId, 'TrackWise status: ERROR');
    }
  }

  private async handleSubscribeCommand(
    chatId: string,
    message: TelegramCommandMessage,
    args: string[]
  ) {
    const token = args[0];

    // 🔒 SECURITY: Enhanced token validation
    if (!token) {
      await this.sendUserMessage(
        chatId,
        '❌ Please provide a token: /subscribe <token>\n\nYou can get your token from Profile > Telegram Integration in TrackWise.'
      );
      return;
    }

    // Validate token format
    if (!this.validateToken(token)) {
      await this.sendUserMessage(
        chatId,
        '❌ Invalid token format. Token must be 10-100 characters (alphanumeric, underscore, hyphen only).'
      );

      logger.warn('Suspicious token format attempt', {
        chatId,
        tokenLength: token.length,
        hasInvalidChars: !/^[a-zA-Z0-9_-]+$/.test(token),
      });
      return;
    }

    try {
      const payload = {
        token,
        telegram_chat_id: Number(chatId),
        telegram_user_id: message.from.id,
      };

      const result = await this.trackwiseFetch(
        '/integrations/telegram/verify',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      );

      if (!result?.userId) {
        throw new Error('Verification response missing userId');
      }

      await db
        .update(users)
        .set({
          telegramUserId: String(message.from.id),
          telegramChatId: chatId,
          telegramUsername: message.from.username || null,
          telegramNotificationsEnabled: 1,
          updatedAt: new Date(),
        })
        .where(eq(users.id, result.userId));

      const name =
        result.name || result.fullName || result.username || result.userId;

      await this.sendUserMessage(
        chatId,
        `✅ Successfully connected as *${escapeMarkdown(
          name
        )}*\\.\n\nYou will now receive bug notifications via Telegram\\.`,
        { parse_mode: 'Markdown' }
      );

      logger.info('User subscribed successfully', {
        userId: result.userId,
        chatId,
        telegramUserId: message.from.id,
      });
    } catch (error) {
      logger.error('Failed to subscribe user via Telegram:', error);
      await this.sendUserMessage(
        chatId,
        '❌ Token is invalid or has already been used. Please generate a new token from your TrackWise profile.'
      );
    }
  }

  private async handleUnsubscribeCommand(
    chatId: string,
    message: TelegramCommandMessage
  ) {
    const user = await this.getUserByChatId(chatId, String(message.from.id));
    if (!user) {
      await this.sendUserMessage(chatId, 'Akun belum terhubung.');
      return;
    }

    try {
      await this.trackwiseFetch('/integrations/telegram/unlink', {
        method: 'POST',
        body: JSON.stringify({
          userId: user.id,
          telegram_chat_id: Number(chatId),
        }),
      });
    } catch (error) {
      logger.warn('Failed to unlink Telegram account from TrackWise:', error);
    }

    await db
      .update(users)
      .set({
        telegramChatId: null,
        telegramNotificationsEnabled: 0,
        updatedAt: new Date(),
      })
      .where(eq(users.id, user.id));

    await this.sendUserMessage(chatId, 'Koneksi Telegram diputus.');
  }

  private async trackwiseFetch(path: string, options: RequestInit = {}) {
    const base = process.env.TRACKWISE_API_BASE;
    if (!base) {
      throw new Error('TRACKWISE_API_BASE is not configured');
    }

    const url = path.startsWith('http') ? path : `${base}${path}`;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(options.headers as Record<string, string> | undefined),
    };

    const token = process.env.TRACKWISE_API_TOKEN;
    if (token && !headers.Authorization) {
      headers.Authorization = `Bearer ${token}`;
    }

    const response = await fetch(url, {
      ...options,
      headers,
    });

    const text = await response.text();
    if (!response.ok) {
      throw new Error(`TrackWise API ${response.status}: ${text}`);
    }

    if (!text) return null;

    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      return JSON.parse(text);
    }

    return text;
  }

  private async getUserByChatId(
    chatId: string,
    fallbackUserId?: string
  ): Promise<MinimalUser | null> {
    const rows = await db
      .select({
        id: users.id,
        username: users.username,
        telegramUserId: users.telegramUserId,
        telegramChatId: users.telegramChatId,
        telegramNotificationsEnabled: users.telegramNotificationsEnabled,
      })
      .from(users)
      .where(eq(users.telegramChatId, chatId))
      .limit(1);

    if (rows.length) {
      return rows[0];
    }

    if (fallbackUserId) {
      const byUserId = await db
        .select({
          id: users.id,
          username: users.username,
          telegramUserId: users.telegramUserId,
          telegramChatId: users.telegramChatId,
          telegramNotificationsEnabled: users.telegramNotificationsEnabled,
        })
        .from(users)
        .where(eq(users.telegramUserId, fallbackUserId))
        .limit(1);

      if (byUserId.length) {
        return byUserId[0];
      }
    }

    return null;
  }

  private async sendMyBugsPage(chatId: string, page = 1) {
    const safePage = page < 1 ? 1 : page;
    const user = await this.getUserByChatId(chatId);

    if (!user) {
      await this.sendUserMessage(chatId, 'Hubungkan dulu: /subscribe <token>');
      return;
    }

    try {
      const pageSize = 5;
      const data = await this.trackwiseFetch(
        `/bugs?assignee=${encodeURIComponent(
          user.id
        )}&page=${safePage}&limit=${pageSize}`
      );

      const items = Array.isArray(data?.items) ? data.items : [];
      if (!items.length) {
        await this.sendUserMessage(chatId, 'Belum ada bug yang ditugaskan.');
        return;
      }

      for (const entry of items) {
        const bug = this.toTelegramBug(entry);
        await this.sendUserMessage(chatId, formatMyBugListItem(bug), {
          parse_mode: 'Markdown',
          reply_markup: myBugItemKeyboard(bug.id),
        });
      }

      const totalPages = Number(data?.totalPages) || safePage;
      await this.sendUserMessage(chatId, `Page ${safePage}/${totalPages}`, {
        reply_markup: myBugsPaginationKeyboard(safePage, totalPages),
        disable_web_page_preview: true,
      });
    } catch (error) {
      logger.error('Failed to load bug list:', error);
      await this.sendUserMessage(chatId, 'Gagal memuat daftar bug.');
    }
  }

  // 🆕 ENHANCEMENT: Full bug list with expanded details
  private async sendMyBugsFullPage(chatId: string, page = 1) {
    const safePage = page < 1 ? 1 : page;
    const user = await this.getUserByChatId(chatId);

    if (!user) {
      await this.sendUserMessage(
        chatId,
        '🔒 Connect your account first: /subscribe <token>'
      );
      return;
    }

    try {
      const pageSize = 3; // Smaller page size for full details
      const data = await this.trackwiseFetch(
        `/bugs?assignee=${encodeURIComponent(
          user.id
        )}&page=${safePage}&limit=${pageSize}`
      );

      const items = Array.isArray(data?.items) ? data.items : [];

      if (!items.length) {
        const message =
          safePage === 1
            ? '🎉 No bugs assigned to you yet!'
            : '❌ Page not found. Back to page 1?';

        const markup =
          safePage > 1 ? myBugsPaginationKeyboard(1, 1) : undefined;

        await this.sendUserMessage(chatId, message, { reply_markup: markup });
        return;
      }

      // Send full bug cards with actions
      for (const entry of items) {
        const bug = this.toTelegramBug(entry);
        await this.sendUserMessage(chatId, renderBugCard(bug), {
          parse_mode: 'Markdown',
          reply_markup: bugActionsKeyboard(bug),
          disable_web_page_preview: true,
        });
      }

      // Pagination info
      const totalPages = Number(data?.totalPages) || safePage;
      await this.sendUserMessage(chatId, `📄 Page ${safePage}/${totalPages}`, {
        reply_markup: myBugsPaginationKeyboard(safePage, totalPages),
      });
    } catch (error) {
      logger.error('Failed to load full bug list:', error);
      await this.sendUserMessage(
        chatId,
        '❌ Failed to load bugs. Please try again.'
      );
    }
  }

  // 🆕 ENHANCEMENT: Show notification settings with interactive toggles
  private async showNotificationSettings(chatId: string) {
    const user = await this.getUserByChatId(chatId);

    if (!user) {
      await this.sendUserMessage(
        chatId,
        '🔒 Connect your account first: /subscribe <token>'
      );
      return;
    }

    try {
      const settings = await this.getUserNotificationSettings(user.id);

      const lines = [
        '*🔔 Your Notification Settings*',
        '',
        `🚨 Bug Assigned: ${
          settings.bugAssigned ? '✅ Enabled' : '❌ Disabled'
        }`,
        `📍 Status Changed: ${
          settings.bugStatusChanged ? '✅ Enabled' : '❌ Disabled'
        }`,
        `💬 New Comments: ${
          settings.bugCommented ? '✅ Enabled' : '❌ Disabled'
        }`,
        `🆕 Bug Created: ${settings.bugCreated ? '✅ Enabled' : '❌ Disabled'}`,
        `🔁 Bug Updated: ${settings.bugUpdated ? '✅ Enabled' : '❌ Disabled'}`,
        '',
        `📱 Telegram Notifications: ${
          settings.telegramEnabled ? '✅ Enabled' : '❌ Disabled'
        }`,
        '',
        '_Use buttons below to toggle settings:_',
      ];

      const keyboard: InlineKeyboardMarkup = {
        inline_keyboard: [
          [
            {
              text: settings.bugAssigned
                ? '🚨 Bug Assigned ✅'
                : '🚨 Bug Assigned ❌',
              callback_data: 'notif:toggle:bugAssigned',
            },
          ],
          [
            {
              text: settings.bugStatusChanged
                ? '📍 Status Changed ✅'
                : '📍 Status Changed ❌',
              callback_data: 'notif:toggle:bugStatusChanged',
            },
          ],
          [
            {
              text: settings.bugCommented ? '💬 Comments ✅' : '💬 Comments ❌',
              callback_data: 'notif:toggle:bugCommented',
            },
          ],
          [
            {
              text: settings.bugCreated
                ? '🆕 Bug Created ✅'
                : '🆕 Bug Created ❌',
              callback_data: 'notif:toggle:bugCreated',
            },
          ],
          [
            {
              text: settings.bugUpdated
                ? '🔁 Bug Updated ✅'
                : '🔁 Bug Updated ❌',
              callback_data: 'notif:toggle:bugUpdated',
            },
          ],
          [
            {
              text: settings.telegramEnabled
                ? '📱 Telegram ✅'
                : '📱 Telegram ❌',
              callback_data: 'notif:toggle:telegramEnabled',
            },
          ],
          [
            { text: '🔄 Refresh', callback_data: 'notif:refresh' },
            { text: '✅ Done', callback_data: 'notif:done' },
          ],
        ],
      };

      await this.sendUserMessage(chatId, lines.join('\n'), {
        parse_mode: 'Markdown',
        reply_markup: keyboard,
      });
    } catch (error) {
      logger.error('Failed to show notification settings:', error);
      await this.sendUserMessage(
        chatId,
        '❌ Failed to load settings. Please try again.'
      );
    }
  }

  // 🆕 ENHANCEMENT: Quick stats command
  private async sendQuickStats(chatId: string) {
    const user = await this.getUserByChatId(chatId);

    if (!user) {
      await this.sendUserMessage(
        chatId,
        '🔒 Connect your account first: /subscribe <token>'
      );
      return;
    }

    try {
      // Fetch bugs summary from API
      const stats = await this.trackwiseFetch(
        `/bugs/stats?assignee=${encodeURIComponent(user.id)}`
      );

      const lines = [
        '*📊 Your Bug Statistics*',
        '',
        `🔴 Open: *${stats?.open || 0}*`,
        `🟡 In Progress: *${stats?.in_progress || 0}*`,
        `🟢 Resolved: *${stats?.resolved || 0}*`,
        `⚫ Closed: *${stats?.closed || 0}*`,
        '',
        `📋 Total Assigned: *${stats?.total || 0}*`,
        `🔥 Critical: *${stats?.critical || 0}*`,
        `🔺 High Priority: *${stats?.high_priority || 0}*`,
        '',
        `_Last updated: ${new Date().toLocaleString('id-ID', {
          timeZone: 'Asia/Jakarta',
        })} WIB_`,
      ];

      const keyboard: InlineKeyboardMarkup = {
        inline_keyboard: [
          [
            { text: '📋 View My Bugs', callback_data: 'mybugs:page:1' },
            { text: '🔄 Refresh', callback_data: 'stats:refresh' },
          ],
        ],
      };

      await this.sendUserMessage(chatId, lines.join('\n'), {
        parse_mode: 'Markdown',
        reply_markup: keyboard,
      });
    } catch (error) {
      logger.error('Failed to fetch quick stats:', error);
      await this.sendUserMessage(
        chatId,
        '❌ Failed to load statistics. The stats endpoint may not be available yet.'
      );
    }
  }

  private async handleCallbackQuery(callback: TelegramCallbackQuery) {
    const callbackId = callback.id;
    const data = callback.data || '';
    const chatId = callback.message?.chat.id
      ? String(callback.message.chat.id)
      : null;

    if (!chatId) {
      await this.answerCallbackQuery(callbackId);
      return;
    }

    // 🚦 SECURITY: Rate limit check for callbacks
    const rateLimitCheck = this.checkUserRateLimit(chatId);
    if (!rateLimitCheck.allowed) {
      await this.answerCallbackQuery(callbackId, rateLimitCheck.message!, true);
      return;
    }

    try {
      if (data.startsWith('mybugs:page:')) {
        const page = data.split(':')[2];

        // 🔒 SECURITY: Validate page number
        if (!this.validatePageNumber(page)) {
          logger.warn('Invalid page number in callback', { page, chatId });
          await this.answerCallbackQuery(
            callbackId,
            '❌ Invalid page number',
            true
          );
          return;
        }

        await this.answerCallbackQuery(callbackId, 'Loading bugs...');
        await this.sendMyBugsPage(chatId, parseInt(page, 10));
        return;
      }

      if (data.startsWith('bug:view:')) {
        const bugId = data.split(':')[2];

        // 🔒 SECURITY: Validate bug ID
        if (!this.validateBugId(bugId)) {
          logger.warn('Invalid bug ID in callback', { bugId, chatId });
          await this.answerCallbackQuery(callbackId, '❌ Invalid bug ID', true);
          return;
        }

        await this.answerCallbackQuery(callbackId, 'Loading bug details...');
        await this.sendBugDetail(chatId, bugId);
        return;
      }

      if (data.startsWith('bug:assign:')) {
        const bugId = data.split(':')[2];

        // 🔒 SECURITY: Validate bug ID
        if (!this.validateBugId(bugId)) {
          logger.warn('Invalid bug ID in assign callback', { bugId, chatId });
          await this.answerCallbackQuery(callbackId, '❌ Invalid bug ID', true);
          return;
        }

        await this.assignBugFromCallback(chatId, callback, bugId);
        return;
      }

      if (data.startsWith('bug:close:')) {
        const bugId = data.split(':')[2];

        // 🔒 SECURITY: Validate bug ID
        if (!this.validateBugId(bugId)) {
          logger.warn('Invalid bug ID in close callback', { bugId, chatId });
          await this.answerCallbackQuery(callbackId, '❌ Invalid bug ID', true);
          return;
        }

        await this.closeBugFromCallback(chatId, callback, bugId);
        return;
      }

      // 🆕 ENHANCEMENT: Notification settings callbacks
      if (data.startsWith('notif:toggle:')) {
        await this.handleNotificationToggle(chatId, callback, data);
        return;
      }

      if (data === 'notif:refresh') {
        await this.answerCallbackQuery(callbackId, '🔄 Refreshing...');
        await this.showNotificationSettings(chatId);
        return;
      }

      if (data === 'notif:done') {
        await this.answerCallbackQuery(callbackId, '✅ Settings saved');
        await this.sendUserMessage(
          chatId,
          '✅ Notification settings saved successfully.'
        );
        return;
      }

      // 🆕 ENHANCEMENT: Stats refresh callback
      if (data === 'stats:refresh') {
        await this.answerCallbackQuery(callbackId, '🔄 Refreshing stats...');
        await this.sendQuickStats(chatId);
        return;
      }

      // Unknown callback
      logger.warn('Unknown callback data', { data, chatId });
      await this.answerCallbackQuery(callbackId, '❌ Unknown action', true);
    } catch (error) {
      logger.error('Failed to process callback query:', error);
      await this.answerCallbackQuery(
        callbackId,
        '❌ An error occurred. Please try again.',
        true
      );
    }
  }

  private async answerCallbackQuery(
    callbackId: string,
    text?: string,
    showAlert = false
  ) {
    try {
      const payload: Record<string, any> = {
        callback_query_id: callbackId,
      };
      if (text) payload.text = text;
      if (showAlert) payload.show_alert = true;

      await this.makeTelegramApiCall('answerCallbackQuery', payload);
    } catch (error) {
      logger.error('Failed to answer callback query:', error);
    }
  }

  private async editMessageText(
    chatId: string,
    messageId: number,
    text: string,
    options: {
      parse_mode?: TelegramMessageData['parse_mode'];
      reply_markup?: InlineKeyboardMarkup;
      disable_web_page_preview?: boolean;
    } = {}
  ) {
    const payload: Record<string, any> = {
      chat_id: chatId,
      message_id: messageId,
      text,
    };
    if (options.parse_mode) payload.parse_mode = options.parse_mode;
    if (typeof options.disable_web_page_preview === 'boolean')
      payload.disable_web_page_preview = options.disable_web_page_preview;
    if (options.reply_markup) payload.reply_markup = options.reply_markup;

    await this.makeTelegramApiCall('editMessageText', payload);
  }

  private toTelegramBug(raw: any): TelegramBug {
    const baseUrl = process.env.FRONTEND_URL || 'https://your-app-url.com';
    const url = raw?.url
      ? String(raw.url)
      : raw?.id
      ? `${baseUrl}/bugs/${raw.id}`
      : undefined;

    return {
      id: raw?.id ?? raw?.bugNumber ?? 'unknown',
      title: raw?.title ?? 'Untitled bug',
      status: raw?.status ?? raw?.bug_status,
      old_status: raw?.old_status ?? raw?.previous_status,
      severity: raw?.severity ?? raw?.bug_severity,
      priority: raw?.priority ?? raw?.bug_priority,
      module: raw?.module ?? raw?.component,
      project_name: raw?.project_name ?? raw?.project ?? raw?.projectName,
      summary: raw?.summary ?? raw?.description ?? '',
      reporter: raw?.reporter
        ? {
            name:
              typeof raw.reporter === 'string'
                ? raw.reporter
                : raw.reporter.name,
          }
        : undefined,
      assignee: raw?.assignee
        ? {
            name:
              typeof raw.assignee === 'string'
                ? raw.assignee
                : raw.assignee.name ||
                  raw.assignee.fullName ||
                  raw.assignee.username,
            userId:
              raw.assignee.userId || raw.assignee.id || raw.assignee.user_id,
            telegram_chat_id:
              raw.assignee.telegram_chat_id || raw.assignee.telegramChatId,
          }
        : undefined,
      url,
    };
  }

  getWebhookSecret() {
    return this.webhookSecret;
  }

  setWebhookSecret(secret: string | null) {
    this.webhookSecret = secret;
  }

  isWebhookSecretValid(token: string | undefined | null) {
    if (!this.webhookSecret) {
      return false;
    }
    return token === this.webhookSecret;
  }

  private async sendBugDetail(chatId: string, bugId: string) {
    const bugData = await this.trackwiseFetch(`/bugs/${bugId}`);
    const bug = this.toTelegramBug(bugData);
    await this.sendUserMessage(chatId, renderBugCard(bug), {
      parse_mode: 'Markdown',
      reply_markup: bugActionsKeyboard(bug),
      disable_web_page_preview: true,
    });
  }

  private async assignBugFromCallback(
    chatId: string,
    callback: TelegramCallbackQuery,
    bugId: string
  ) {
    const user = await this.getUserByChatId(chatId, String(callback.from.id));
    if (!user) {
      await this.answerCallbackQuery(
        callback.id,
        'Hubungkan akun dengan /subscribe.',
        true
      );
      return;
    }

    await this.trackwiseFetch(`/bugs/${bugId}/assign`, {
      method: 'POST',
      body: JSON.stringify({ assignee: user.id }),
    });

    const bugData = await this.trackwiseFetch(`/bugs/${bugId}`);
    const bug = this.toTelegramBug(bugData);

    if (callback.message?.message_id) {
      try {
        await this.editMessageText(
          chatId,
          callback.message.message_id,
          renderBugCard(bug),
          {
            parse_mode: 'Markdown',
            reply_markup: bugActionsKeyboard(bug),
            disable_web_page_preview: true,
          }
        );
      } catch (error) {
        logger.warn('Failed to edit message after assign:', error);
      }
    } else {
      await this.sendBugDetail(chatId, bugId);
    }

    await this.answerCallbackQuery(callback.id, 'Bug ditugaskan.');
    await this.sendUserMessage(chatId, 'Bug ditugaskan kepadamu.');
  }

  private async closeBugFromCallback(
    chatId: string,
    callback: TelegramCallbackQuery,
    bugId: string
  ) {
    await this.trackwiseFetch(`/bugs/${bugId}/close`, {
      method: 'POST',
      body: JSON.stringify({ reason: 'Closed via Telegram' }),
    });

    const bugData = await this.trackwiseFetch(`/bugs/${bugId}`);
    const bug = this.toTelegramBug(bugData);

    if (callback.message?.message_id) {
      try {
        await this.editMessageText(
          chatId,
          callback.message.message_id,
          renderBugCard(bug),
          {
            parse_mode: 'Markdown',
            reply_markup: bugActionsKeyboard(bug),
            disable_web_page_preview: true,
          }
        );
      } catch (error) {
        logger.warn('Failed to edit message after close:', error);
      }
    } else {
      await this.sendBugDetail(chatId, bugId);
    }

    await this.answerCallbackQuery(callback.id, 'Bug ditutup.');
    await this.sendUserMessage(chatId, 'Bug berhasil ditutup.');
  }

  // 🆕 ENHANCEMENT: Handle notification toggle callbacks
  private async handleNotificationToggle(
    chatId: string,
    callback: TelegramCallbackQuery,
    data: string
  ) {
    const user = await this.getUserByChatId(chatId, String(callback.from.id));

    if (!user) {
      await this.answerCallbackQuery(
        callback.id,
        '🔒 Account not connected',
        true
      );
      return;
    }

    try {
      const settingKey = data.split(':')[2] as keyof NotificationSettingsRow;
      const currentSettings = await this.getUserNotificationSettings(user.id);

      // Toggle the setting
      const update: Partial<NotificationSettingsRow> = {};
      const currentValue = currentSettings[settingKey];

      if (typeof currentValue === 'number') {
        update[settingKey] = currentValue ? 0 : 1;
      } else {
        logger.warn('Invalid notification setting key', { settingKey });
        await this.answerCallbackQuery(callback.id, '❌ Invalid setting', true);
        return;
      }

      await this.updateUserNotificationSettings(user.id, update);
      await this.answerCallbackQuery(callback.id, '✅ Setting toggled');

      // Refresh the settings display
      await this.showNotificationSettings(chatId);
    } catch (error) {
      logger.error('Failed to toggle notification setting:', error);
      await this.answerCallbackQuery(
        callback.id,
        '❌ Failed to update setting',
        true
      );
    }
  }

  async sendBugNotification(
    chatId: string,
    notification: {
      type: string;
      userId: string;
      title: string;
      message: string;
    },
    bugNumber?: number,
    bugData?: any
  ) {
    try {
      const userSettings = await this.getUserSettings(notification.userId);

      // Check if user has Telegram enabled and configured
      if (
        !userSettings.telegram_notifications_enabled ||
        (!userSettings.telegram_chat_id && !userSettings.telegram_user_id)
      ) {
        logger.info('User Telegram notifications disabled or not configured', {
          userId: notification.userId,
          enabled: userSettings.telegram_notifications_enabled,
          hasChatId: !!userSettings.telegram_chat_id,
        });
        return;
      }

      const prefs = await this.getUserNotificationSettings(notification.userId);
      if (prefs.telegramEnabled !== 1) {
        logger.info('Telegram notifications disabled in user preferences', {
          userId: notification.userId,
        });
        return;
      }

      const event = notification.type as TelegramEventType;
      if (!this.isNotificationTypeEnabled(event, prefs)) {
        logger.info('Notification type disabled for user', {
          userId: notification.userId,
          eventType: event,
          preferences: prefs,
        });
        return;
      }

      const bug = this.toTelegramBug({
        ...bugData,
        id: bugData?.id ?? bugNumber,
      });

      const actors: TelegramActors = {
        comment_author: bugData?.comment_author,
        updated_by: bugData?.updated_by,
        reporter:
          typeof bugData?.reporter === 'string' ? bugData.reporter : undefined,
        assigned_user:
          typeof bugData?.assigned_to === 'string'
            ? bugData.assigned_to
            : undefined,
      };

      const extras: TelegramEventExtras = {
        comment_excerpt: bugData?.comment_excerpt,
        change_summary: bugData?.change_summary,
        notification_message: notification.message,
      };

      const template = buildBugNotificationTemplate(event, bug, actors, extras);

      await this.sendMessage({
        telegram_chat_id: chatId,
        telegram_user_id: userSettings.telegram_user_id || undefined,
        user_id: notification.userId,
        bug_id: bug.id,
        message: template.text,
        parse_mode: template.parse_mode,
        reply_markup: template.reply_markup,
        disable_web_page_preview: template.disable_web_page_preview,
        message_type: event,
      });

      logger.info('Bug notification sent successfully', {
        userId: notification.userId,
        chatId,
        eventType: event,
        bugId: bug.id,
      });
    } catch (error) {
      logger.error('Failed to send bug notification:', {
        error: error instanceof Error ? error.message : String(error),
        userId: notification.userId,
        notificationType: notification.type,
        bugNumber,
      });
      // Don't throw - notification failure should not break the main flow
    }
  }

  private isNotificationTypeEnabled(
    event: TelegramEventType,
    prefs: NotificationSettingsRow
  ): boolean {
    switch (event) {
      case 'bug_assigned':
        return prefs.bugAssigned === 1;
      case 'bug_status_changed':
        return prefs.bugStatusChanged === 1;
      case 'bug_commented':
        return prefs.bugCommented === 1;
      case 'bug_created':
        return prefs.bugCreated === 1;
      case 'bug_updated':
        return prefs.bugUpdated === 1;
      default:
        return false;
    }
  }
}

export const telegramService = new TelegramService();

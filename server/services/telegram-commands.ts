import { TelegramService } from './telegram.service';
import { logger } from '../lib/logger';

export interface CommandContext {
  chatId: string;
  message: any;
  args: string[];
  service: TelegramService;
}

export type CommandHandler = (ctx: CommandContext) => Promise<void>;

export interface CommandDefinition {
  handler: CommandHandler;
  description: string;
  requireAuth: boolean;
  aliases?: string[];
}

/**
 * 🎯 Command Registry Pattern
 * Provides scalable command management for Telegram bot
 */
export class TelegramCommandRegistry {
  private handlers = new Map<string, CommandDefinition>();

  /**
   * Register a new command handler
   */
  register(
    command: string,
    handler: CommandHandler,
    description: string,
    requireAuth = false,
    aliases: string[] = []
  ) {
    const definition: CommandDefinition = {
      handler,
      description,
      requireAuth,
      aliases,
    };

    this.handlers.set(command, definition);

    // Register aliases
    for (const alias of aliases) {
      this.handlers.set(alias, definition);
    }
  }

  /**
   * Execute a command by name
   * @returns true if command was found, false if unknown
   */
  async execute(command: string, ctx: CommandContext): Promise<boolean> {
    const definition = this.handlers.get(command);

    if (!definition) {
      await this.sendUnknownCommandMessage(ctx);
      return false;
    }

    // Check auth if required
    if (definition.requireAuth) {
      const isAuthenticated = await this.checkAuthentication(ctx);
      if (!isAuthenticated) {
        await this.sendAuthRequiredMessage(ctx);
        return true; // Command was found, but auth required
      }
    }

    try {
      await definition.handler(ctx);
      return true;
    } catch (error) {
      logger.error(`Command ${command} failed`, {
        error: error instanceof Error ? error.message : String(error),
        chatId: ctx.chatId,
      });

      await ctx.service['sendUserMessage'](
        ctx.chatId,
        '❌ An error occurred while processing your command. Please try again later.'
      );
      return true; // Command was found, but execution failed
    }
  }

  /**
   * Check if user is authenticated
   */
  private async checkAuthentication(ctx: CommandContext): Promise<boolean> {
    try {
      const user = await ctx.service['getUserByChatId'](ctx.chatId);
      return !!user;
    } catch (error) {
      logger.error('Failed to check authentication', {
        error: error instanceof Error ? error.message : String(error),
        chatId: ctx.chatId,
      });
      return false;
    }
  }

  /**
   * Send authentication required message
   */
  private async sendAuthRequiredMessage(ctx: CommandContext): Promise<void> {
    await ctx.service['sendUserMessage'](
      ctx.chatId,
      '🔒 *Authentication Required*\n\n' +
        'Please connect your TrackWise account first:\n' +
        '1. Use /subscribe <token> with a token from your profile\n' +
        '2. Or use /start to connect with your Telegram username',
      { parse_mode: 'Markdown' }
    );
  }

  /**
   * Send unknown command message
   */
  private async sendUnknownCommandMessage(ctx: CommandContext): Promise<void> {
    await ctx.service['sendUserMessage'](
      ctx.chatId,
      '❓ Unknown command. Use /help to see available commands.'
    );
  }

  /**
   * Get help text with all commands
   */
  getHelp(): string {
    const lines: string[] = ['*📚 Available Commands:*', ''];

    const publicCommands: string[] = [];
    const authCommands: string[] = [];
    const seen = new Set<CommandHandler>();

    // Fix: Use Array.from for iteration compatibility
    for (const [cmd, def] of Array.from(this.handlers.entries())) {
      // Skip aliases (only show primary command)
      if (seen.has(def.handler)) continue;
      seen.add(def.handler);

      const authMark = def.requireAuth ? '🔒' : '';
      const commandLine = `${cmd} ${authMark}— ${def.description}`;

      if (def.requireAuth) {
        authCommands.push(commandLine);
      } else {
        publicCommands.push(commandLine);
      }
    }

    if (publicCommands.length > 0) {
      lines.push('*Public Commands:*');
      lines.push(...publicCommands.map((c) => `  ${c}`));
      lines.push('');
    }

    if (authCommands.length > 0) {
      lines.push('*Authenticated Commands:*');
      lines.push(...authCommands.map((c) => `  ${c}`));
      lines.push('');
    }

    lines.push('🔒 = Requires account connection');

    return lines.join('\n');
  }

  /**
   * Get list of all registered commands (as Map for full metadata)
   */
  getCommands(): Map<string, CommandDefinition> {
    return this.handlers;
  }

  /**
   * Get list of command names only
   */
  getCommandNames(): string[] {
    return Array.from(this.handlers.keys());
  }

  /**
   * Check if a command exists
   */
  hasCommand(command: string): boolean {
    return this.handlers.has(command);
  }
}

/**
 * Factory function to create registry with default commands
 */
export function createTelegramCommandRegistry(
  service: TelegramService
): TelegramCommandRegistry {
  const registry = new TelegramCommandRegistry();

  // ============================================
  // PUBLIC COMMANDS
  // ============================================

  registry.register(
    '/start',
    async (ctx) => {
      await service['handleStartConnectCommand'](ctx.chatId, ctx.message);
    },
    'Connect your TrackWise account',
    false,
    ['/connect']
  );

  registry.register(
    '/help',
    async (ctx) => {
      const helpText = registry.getHelp();
      await service['sendUserMessage'](ctx.chatId, helpText, {
        parse_mode: 'Markdown',
      });
    },
    'Show this help message',
    false
  );

  registry.register(
    '/ping',
    async (ctx) => {
      const startTime = Date.now();
      await service['sendUserMessage'](ctx.chatId, '🏓 Pong!');
      const elapsed = Date.now() - startTime;
      logger.info('Ping command executed', { elapsed, chatId: ctx.chatId });
    },
    'Check if bot is online',
    false
  );

  registry.register(
    '/status',
    async (ctx) => {
      await service['handleStatusCommand'](ctx.chatId);
    },
    'Check TrackWise server status',
    false
  );

  registry.register(
    '/subscribe',
    async (ctx) => {
      await service['handleSubscribeCommand'](
        ctx.chatId,
        ctx.message,
        ctx.args
      );
    },
    'Connect account with token from your profile',
    false
  );

  // ============================================
  // AUTHENTICATED COMMANDS
  // ============================================

  registry.register(
    '/unsubscribe',
    async (ctx) => {
      await service['handleUnsubscribeCommand'](ctx.chatId, ctx.message);
    },
    'Disconnect your Telegram account',
    true
  );

  registry.register(
    '/mybugs',
    async (ctx) => {
      const page = ctx.args[0] ? parseInt(ctx.args[0], 10) : 1;
      await service['sendMyBugsPage'](ctx.chatId, page);
    },
    'View your assigned bugs (compact list)',
    true
  );

  registry.register(
    '/mybugsfull',
    async (ctx) => {
      const page = ctx.args[0] ? parseInt(ctx.args[0], 10) : 1;
      await service['sendMyBugsFullPage'](ctx.chatId, page);
    },
    'View bugs with full details (expanded cards)',
    true
  );

  registry.register(
    '/notifications',
    async (ctx) => {
      await service['showNotificationSettings'](ctx.chatId);
    },
    'Manage your notification preferences',
    true,
    ['/settings', '/prefs']
  );

  registry.register(
    '/quickstats',
    async (ctx) => {
      await service['sendQuickStats'](ctx.chatId);
    },
    'Show your bug statistics',
    true,
    ['/stats', '/summary']
  );

  return registry;
}

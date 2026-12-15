import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  TelegramCommandRegistry,
  createTelegramCommandRegistry,
  CommandContext,
} from '../../server/services/telegram-commands';
import type { TelegramService } from '../../server/services/telegram.service';

// Mock TelegramService
const createMockTelegramService = (): Partial<TelegramService> => ({
  sendUserMessage: vi.fn().mockResolvedValue(undefined),
  getUserByChatId: vi.fn().mockResolvedValue(null),
  answerCallbackQuery: vi.fn().mockResolvedValue(undefined),
  trackwiseFetch: vi.fn().mockResolvedValue({ data: [] }),
});

describe('TelegramCommandRegistry', () => {
  let registry: TelegramCommandRegistry;
  let mockService: Partial<TelegramService>;

  beforeEach(() => {
    mockService = createMockTelegramService();
    registry = new TelegramCommandRegistry();
  });

  describe('Command Registration', () => {
    it('should register a command with handler', () => {
      const handler = vi.fn().mockResolvedValue(undefined);

      registry.register('/test', handler, 'Test command');

      const commands = registry.getCommands();
      expect(commands.has('/test')).toBe(true);
    });

    it('should register command with aliases', () => {
      const handler = vi.fn().mockResolvedValue(undefined);

      registry.register('/test', handler, 'Test command', false, [
        '/t',
        '/tst',
      ]);

      const commands = registry.getCommands();
      expect(commands.has('/test')).toBe(true);
      expect(commands.has('/t')).toBe(true);
      expect(commands.has('/tst')).toBe(true);
    });

    it('should register command with authentication requirement', () => {
      const handler = vi.fn().mockResolvedValue(undefined);

      registry.register('/protected', handler, 'Protected command', true);

      const commands = registry.getCommands();
      const command = commands.get('/protected');
      expect(command?.requireAuth).toBe(true);
    });

    it('should register multiple commands without conflicts', () => {
      const handler1 = vi.fn().mockResolvedValue(undefined);
      const handler2 = vi.fn().mockResolvedValue(undefined);

      registry.register('/cmd1', handler1, 'Command 1');
      registry.register('/cmd2', handler2, 'Command 2');

      const commands = registry.getCommands();
      expect(commands.size).toBeGreaterThanOrEqual(2);
      expect(commands.has('/cmd1')).toBe(true);
      expect(commands.has('/cmd2')).toBe(true);
    });

    it('should allow overriding existing command', () => {
      const handler1 = vi.fn().mockResolvedValue(undefined);
      const handler2 = vi.fn().mockResolvedValue(undefined);

      registry.register('/test', handler1, 'Test 1');
      registry.register('/test', handler2, 'Test 2'); // Override

      const commands = registry.getCommands();
      const command = commands.get('/test');
      expect(command?.handler).toBe(handler2);
      expect(command?.description).toBe('Test 2');
    });
  });

  describe('Command Execution', () => {
    it('should execute registered command with context', async () => {
      const handler = vi.fn().mockResolvedValue(undefined);
      const ctx: CommandContext = {
        chatId: '123456',
        message: {
          message_id: 1,
          chat: { id: 123456, type: 'private' },
          date: Date.now(),
        },
        args: ['arg1', 'arg2'],
        service: mockService as TelegramService,
      };

      registry.register('/test', handler, 'Test command');

      await registry.execute('/test', ctx);

      expect(handler).toHaveBeenCalledWith(ctx);
      expect(handler).toHaveBeenCalledTimes(1);
    });

    it('should return false for unknown command', async () => {
      const ctx: CommandContext = {
        chatId: '123456',
        message: {
          message_id: 1,
          chat: { id: 123456, type: 'private' },
          date: Date.now(),
        },
        args: [],
        service: mockService as TelegramService,
      };

      const result = await registry.execute('/unknown', ctx);

      expect(result).toBe(false);
    });

    it('should resolve command aliases before execution', async () => {
      const handler = vi.fn().mockResolvedValue(undefined);
      const ctx: CommandContext = {
        chatId: '123456',
        message: {
          message_id: 1,
          chat: { id: 123456, type: 'private' },
          date: Date.now(),
        },
        args: [],
        service: mockService as TelegramService,
      };

      registry.register('/test', handler, 'Test command', false, ['/t']);

      await registry.execute('/t', ctx); // Use alias

      expect(handler).toHaveBeenCalledWith(ctx);
    });

    it('should enforce authentication for protected commands', async () => {
      const handler = vi.fn().mockResolvedValue(undefined);
      const ctx: CommandContext = {
        chatId: '123456',
        message: {
          message_id: 1,
          chat: { id: 123456, type: 'private' },
          date: Date.now(),
        },
        args: [],
        service: mockService as TelegramService,
      };

      // Mock getUserByChatId to return null (not authenticated)
      vi.spyOn(
        mockService,
        'getUserByChatId' as keyof typeof mockService
      ).mockResolvedValue(null);

      registry.register('/protected', handler, 'Protected command', true);

      const result = await registry.execute('/protected', ctx);

      expect(result).toBe(true); // Command was found
      expect(handler).not.toHaveBeenCalled(); // But not executed
      expect(mockService.sendUserMessage).toHaveBeenCalledWith(
        ctx.chatId,
        expect.stringContaining('🔒 *Authentication Required*'),
        expect.objectContaining({ parse_mode: 'Markdown' })
      );
    });

    it('should allow execution for authenticated users on protected commands', async () => {
      const handler = vi.fn().mockResolvedValue(undefined);
      const ctx: CommandContext = {
        chatId: '123456',
        message: {
          message_id: 1,
          chat: { id: 123456, type: 'private' },
          date: Date.now(),
        },
        args: [],
        service: mockService as TelegramService,
      };

      // Mock getUserByChatId to return a user (authenticated)
      vi.spyOn(
        mockService,
        'getUserByChatId' as keyof typeof mockService
      ).mockResolvedValue({
        id: 1,
        email: 'test@example.com',
        name: 'Test User',
        telegramChatId: '123456',
      } as any);

      registry.register('/protected', handler, 'Protected command', true);

      await registry.execute('/protected', ctx);

      expect(handler).toHaveBeenCalledWith(ctx);
    });

    it('should handle errors in command handler gracefully', async () => {
      const handler = vi.fn().mockRejectedValue(new Error('Handler error'));
      const ctx: CommandContext = {
        chatId: '123456',
        message: {
          message_id: 1,
          chat: { id: 123456, type: 'private' },
          date: Date.now(),
        },
        args: [],
        service: mockService as TelegramService,
      };

      registry.register('/error', handler, 'Error command');

      await registry.execute('/error', ctx);

      expect(mockService.sendUserMessage).toHaveBeenCalledWith(
        ctx.chatId,
        expect.stringContaining('error')
      );
    });

    it('should pass args array to command handler', async () => {
      const handler = vi.fn().mockResolvedValue(undefined);
      const ctx: CommandContext = {
        chatId: '123456',
        message: {
          message_id: 1,
          chat: { id: 123456, type: 'private' },
          date: Date.now(),
        },
        args: ['page', '2'],
        service: mockService as TelegramService,
      };

      registry.register('/test', handler, 'Test command');

      await registry.execute('/test', ctx);

      expect(handler).toHaveBeenCalledWith(
        expect.objectContaining({
          args: ['page', '2'],
        })
      );
    });
  });

  describe('Help Generation', () => {
    it('should generate help text from registered commands', () => {
      const handler1 = vi.fn().mockResolvedValue(undefined);
      const handler2 = vi.fn().mockResolvedValue(undefined);
      registry.register('/cmd1', handler1, 'Command 1');
      registry.register('/cmd2', handler2, 'Command 2');

      const helpText = registry.getHelp();

      expect(helpText).toContain('*📚 Available Commands:*');
      expect(helpText).toContain('/cmd1');
      expect(helpText).toContain('Command 1');
      expect(helpText).toContain('/cmd2');
      expect(helpText).toContain('Command 2');
    });

    it('should separate public and authenticated commands in help', () => {
      registry.register('/public', vi.fn(), 'Public command', false);
      registry.register('/auth', vi.fn(), 'Auth command', true);

      const helpText = registry.getHelp();

      expect(helpText).toContain('*Public Commands:*');
      expect(helpText).toContain('🔒 = Requires account connection');
    });

    it('should not show aliases in help text', () => {
      registry.register('/test', vi.fn(), 'Test command', false, [
        '/t',
        '/tst',
      ]);

      const helpText = registry.getHelp();

      // Should show main command
      expect(helpText).toContain('/test');

      // Should not show aliases separately
      const aliasMatches = (helpText.match(/\/t\b/g) || []).length;
      expect(aliasMatches).toBe(0); // Alias not in help
    });

    it('should return helpful message when no commands registered', () => {
      const emptyRegistry = new TelegramCommandRegistry();

      const helpText = emptyRegistry.getHelp();

      expect(helpText).toContain('*📚 Available Commands:*');
      expect(helpText).toContain('🔒 = Requires account connection');
    });
  });

  describe('Command Listing', () => {
    it('should return all registered commands including aliases', () => {
      registry.register('/cmd1', vi.fn(), 'Command 1');
      registry.register('/cmd2', vi.fn(), 'Command 2', false, ['/c2']);

      const commands = registry.getCommands();

      expect(commands.size).toBeGreaterThanOrEqual(3);
      expect(commands.has('/cmd1')).toBe(true);
      expect(commands.has('/cmd2')).toBe(true);
      expect(commands.has('/c2')).toBe(true);
    });

    it('should return command metadata', () => {
      const handler = vi.fn();
      registry.register('/test', handler, 'Test description', true);

      const commands = registry.getCommands();
      const cmd = commands.get('/test');

      expect(cmd).toBeDefined();
      expect(cmd?.handler).toBe(handler);
      expect(cmd?.description).toBe('Test description');
      expect(cmd?.requireAuth).toBe(true);
    });
  });
});

describe('createTelegramCommandRegistry', () => {
  let mockService: Partial<TelegramService>;

  beforeEach(() => {
    mockService = createMockTelegramService();
  });

  it('should create registry with default commands', () => {
    const registry = createTelegramCommandRegistry(
      mockService as TelegramService
    );
    const commands = registry.getCommands();

    // Check for key public commands
    expect(commands.has('/start')).toBe(true);
    expect(commands.has('/help')).toBe(true);
    expect(commands.has('/ping')).toBe(true);
    expect(commands.has('/status')).toBe(true);
  });

  it('should register authenticated commands', () => {
    const registry = createTelegramCommandRegistry(
      mockService as TelegramService
    );
    const commands = registry.getCommands();

    // Check for authenticated commands
    expect(commands.has('/mybugs')).toBe(true);
    expect(commands.has('/mybugsfull')).toBe(true);
    expect(commands.has('/notifications')).toBe(true);
    expect(commands.has('/quickstats')).toBe(true);
  });

  it('should register command aliases', () => {
    const registry = createTelegramCommandRegistry(
      mockService as TelegramService
    );
    const commands = registry.getCommands();

    // Check aliases
    expect(commands.has('/connect')).toBe(true); // alias for /start
    expect(commands.has('/settings')).toBe(true); // alias for /notifications
    expect(commands.has('/stats')).toBe(true); // alias for /quickstats
  });

  it('should set authentication requirements correctly', () => {
    const registry = createTelegramCommandRegistry(
      mockService as TelegramService
    );
    const commands = registry.getCommands();

    // Public commands should not require auth
    expect(commands.get('/start')?.requireAuth).toBe(false);
    expect(commands.get('/help')?.requireAuth).toBe(false);

    // Protected commands should require auth
    expect(commands.get('/mybugs')?.requireAuth).toBe(true);
    expect(commands.get('/notifications')?.requireAuth).toBe(true);
  });

  it('should bind command handlers to service', async () => {
    const registry = createTelegramCommandRegistry(
      mockService as TelegramService
    );
    const ctx: CommandContext = {
      chatId: '123456',
      message: {
        message_id: 1,
        chat: { id: 123456, type: 'private' },
        date: Date.now(),
      },
      args: [],
      service: mockService as TelegramService,
    };

    await registry.execute('/ping', ctx);

    // Should call sendUserMessage from the service
    expect(mockService.sendUserMessage).toHaveBeenCalled();
  });
});

describe('Edge Cases', () => {
  let registry: TelegramCommandRegistry;
  let mockService: Partial<TelegramService>;

  beforeEach(() => {
    mockService = createMockTelegramService();
    registry = new TelegramCommandRegistry();
  });

  it('should handle empty command string', async () => {
    const ctx: CommandContext = {
      chatId: '123456',
      message: {
        message_id: 1,
        chat: { id: 123456, type: 'private' },
        date: Date.now(),
      },
      args: [],
      service: mockService as TelegramService,
    };

    const result = await registry.execute('', ctx);

    expect(result).toBe(false);
  });

  it('should handle command without leading slash', async () => {
    const handler = vi.fn().mockResolvedValue(undefined);
    const ctx: CommandContext = {
      chatId: '123456',
      message: {
        message_id: 1,
        chat: { id: 123456, type: 'private' },
        date: Date.now(),
      },
      args: [],
      service: mockService as TelegramService,
    };

    registry.register('/test', handler, 'Test');

    // Try executing without slash
    const result = await registry.execute('test', ctx);

    expect(result).toBe(false);
    expect(handler).not.toHaveBeenCalled();
  });

  it('should handle case-sensitive commands', async () => {
    const handler = vi.fn().mockResolvedValue(undefined);
    const ctx: CommandContext = {
      chatId: '123456',
      message: {
        message_id: 1,
        chat: { id: 123456, type: 'private' },
        date: Date.now(),
      },
      args: [],
      service: mockService as TelegramService,
    };

    registry.register('/test', handler, 'Test');

    // Try with different case
    const result = await registry.execute('/TEST', ctx);

    expect(result).toBe(false);
    expect(handler).not.toHaveBeenCalled();
  });

  it('should handle concurrent command executions', async () => {
    const handler = vi.fn().mockResolvedValue(undefined);
    const ctx1: CommandContext = {
      chatId: '111',
      message: {
        message_id: 1,
        chat: { id: 111, type: 'private' },
        date: Date.now(),
      },
      args: [],
      service: mockService as TelegramService,
    };
    const ctx2: CommandContext = {
      chatId: '222',
      message: {
        message_id: 2,
        chat: { id: 222, type: 'private' },
        date: Date.now(),
      },
      args: [],
      service: mockService as TelegramService,
    };

    registry.register('/test', handler, 'Test');

    // Execute concurrently
    await Promise.all([
      registry.execute('/test', ctx1),
      registry.execute('/test', ctx2),
    ]);

    expect(handler).toHaveBeenCalledTimes(2);
  });
});

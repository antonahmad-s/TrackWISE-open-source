/**
 * Comprehensive Logging Service
 * Structured logging with multiple levels and transports
 */

import { Hono } from 'hono';

export enum LogLevel {
  DEBUG = 0,
  INFO = 1,
  WARN = 2,
  ERROR = 3,
  CRITICAL = 4,
}

export interface LogEntry {
  timestamp: string;
  level: LogLevel;
  levelName: string;
  message: string;
  service: string;
  userId?: string;
  requestId?: string;
  ip?: string;
  userAgent?: string;
  method?: string;
  url?: string;
  statusCode?: number;
  responseTime?: number;
  error?: {
    name: string;
    message: string;
    stack?: string;
  };
  metadata?: Record<string, any>;
}

class Logger {
  private logs: LogEntry[] = [];
  private readonly MAX_LOGS = 10000; // Keep last 10k logs in memory
  private logLevel: LogLevel = LogLevel.INFO;

  constructor(logLevel: LogLevel = LogLevel.INFO) {
    this.logLevel = logLevel;
  }

  setLogLevel(level: LogLevel): void {
    this.logLevel = level;
  }

  private shouldLog(level: LogLevel): boolean {
    return level >= this.logLevel;
  }

  private createLogEntry(
    level: LogLevel,
    message: string,
    service: string,
    metadata?: Record<string, any>
  ): LogEntry {
    return {
      timestamp: new Date().toISOString(),
      level,
      levelName: LogLevel[level],
      message,
      service,
      ...metadata,
    };
  }

  private addLog(entry: LogEntry): void {
    this.logs.push(entry);

    // Keep only the most recent logs
    if (this.logs.length > this.MAX_LOGS) {
      this.logs = this.logs.slice(-this.MAX_LOGS);
    }

    // Log entry recorded
  }

  private getLogColor(level: LogLevel): string {
    switch (level) {
      case LogLevel.DEBUG:
        return '\x1b[36m'; // Cyan
      case LogLevel.INFO:
        return '\x1b[32m'; // Green
      case LogLevel.WARN:
        return '\x1b[33m'; // Yellow
      case LogLevel.ERROR:
        return '\x1b[31m'; // Red
      case LogLevel.CRITICAL:
        return '\x1b[35m'; // Magenta
      default:
        return '\x1b[0m'; // Reset
    }
  }

  debug(
    message: string,
    service: string = 'app',
    metadata?: Record<string, any>
  ): void {
    if (this.shouldLog(LogLevel.DEBUG)) {
      this.addLog(
        this.createLogEntry(LogLevel.DEBUG, message, service, metadata)
      );
    }
  }

  info(
    message: string,
    service: string = 'app',
    metadata?: Record<string, any>
  ): void {
    if (this.shouldLog(LogLevel.INFO)) {
      this.addLog(
        this.createLogEntry(LogLevel.INFO, message, service, metadata)
      );
    }
  }

  warn(
    message: string,
    service: string = 'app',
    metadata?: Record<string, any>
  ): void {
    if (this.shouldLog(LogLevel.WARN)) {
      this.addLog(
        this.createLogEntry(LogLevel.WARN, message, service, metadata)
      );
    }
  }

  error(
    message: string,
    service: string = 'app',
    error?: Error,
    metadata?: Record<string, any>
  ): void {
    if (this.shouldLog(LogLevel.ERROR)) {
      const errorData = error
        ? {
            name: error.name,
            message: error.message,
            stack: error.stack,
          }
        : undefined;

      this.addLog(
        this.createLogEntry(LogLevel.ERROR, message, service, {
          ...metadata,
          error: errorData,
        })
      );
    }
  }

  critical(
    message: string,
    service: string = 'app',
    error?: Error,
    metadata?: Record<string, any>
  ): void {
    if (this.shouldLog(LogLevel.CRITICAL)) {
      const errorData = error
        ? {
            name: error.name,
            message: error.message,
            stack: error.stack,
          }
        : undefined;

      this.addLog(
        this.createLogEntry(LogLevel.CRITICAL, message, service, {
          ...metadata,
          error: errorData,
        })
      );
    }
  }

  // Request logging middleware
  requestLogger(service: string = 'api') {
    return async (c: any, next: any) => {
      const startTime = Date.now();
      const requestId = crypto.randomUUID().substring(0, 8);

      // Log incoming request
      this.info('Request started', service, {
        requestId,
        method: c.req.method,
        url: c.req.url,
        ip:
          c.req.header('cf-connecting-ip') ||
          c.req.header('x-forwarded-for') ||
          'unknown',
        userAgent: c.req.header('user-agent'),
      });

      // Add request ID to context for downstream use
      c.set('requestId', requestId);

      try {
        await next();

        const responseTime = Date.now() - startTime;
        const statusCode = c.res.status;

        // Log successful response
        this.info('Request completed', service, {
          requestId,
          method: c.req.method,
          url: c.req.url,
          statusCode,
          responseTime,
        });
      } catch (error: any) {
        const responseTime = Date.now() - startTime;

        // Log error response
        this.error('Request failed', service, error, {
          requestId,
          method: c.req.method,
          url: c.req.url,
          responseTime,
        });

        throw error;
      }
    };
  }

  // Security event logging
  logSecurityEvent(
    event: string,
    userId?: string,
    ip?: string,
    metadata?: Record<string, any>
  ): void {
    this.warn(`Security event: ${event}`, 'security', {
      userId,
      ip,
      ...metadata,
    });
  }

  // Audit logging for user actions
  logAudit(
    action: string,
    userId: string,
    resource: string,
    resourceId?: string,
    changes?: Record<string, any>,
    ip?: string
  ): void {
    this.info(`Audit: ${action}`, 'audit', {
      userId,
      resource,
      resourceId,
      changes,
      ip,
    });
  }

  // Get recent logs
  getLogs(limit: number = 100, level?: LogLevel): LogEntry[] {
    let filteredLogs = this.logs;

    if (level !== undefined) {
      filteredLogs = filteredLogs.filter((log) => log.level >= level);
    }

    return filteredLogs.slice(-limit);
  }

  // Get logs by service
  getLogsByService(service: string, limit: number = 100): LogEntry[] {
    return this.logs.filter((log) => log.service === service).slice(-limit);
  }

  // Clear logs
  clearLogs(): void {
    this.logs = [];
  }

  // Export logs for external analysis
  exportLogs(): LogEntry[] {
    return [...this.logs];
  }
}

// Global logger instance
const logger = new Logger(LogLevel.INFO);

// Create logging API routes
const loggingApp = new Hono();

// Get recent logs
loggingApp.get('/api/logs', async (c) => {
  const limit = parseInt(c.req.query('limit') || '100');
  const level = c.req.query('level')
    ? parseInt(c.req.query('level')!)
    : undefined;
  const service = c.req.query('service');

  let logs: LogEntry[];

  if (service) {
    logs = logger.getLogsByService(service, limit);
  } else {
    logs = logger.getLogs(limit, level);
  }

  return c.json({
    logs,
    total: logs.length,
    timestamp: new Date().toISOString(),
  });
});

// Get log statistics
loggingApp.get('/api/logs/stats', async (c) => {
  const logs = logger.getLogs(10000); // Get all recent logs

  const stats = {
    total: logs.length,
    byLevel: {
      debug: logs.filter((l) => l.level === LogLevel.DEBUG).length,
      info: logs.filter((l) => l.level === LogLevel.INFO).length,
      warn: logs.filter((l) => l.level === LogLevel.WARN).length,
      error: logs.filter((l) => l.level === LogLevel.ERROR).length,
      critical: logs.filter((l) => l.level === LogLevel.CRITICAL).length,
    },
    byService: {} as Record<string, number>,
    recentErrors: logs
      .filter((l) => l.level >= LogLevel.ERROR)
      .slice(-10)
      .map((l) => ({
        timestamp: l.timestamp,
        level: l.levelName,
        service: l.service,
        message: l.message,
        error: l.error?.message,
      })),
  };

  // Count by service
  logs.forEach((log) => {
    stats.byService[log.service] = (stats.byService[log.service] || 0) + 1;
  });

  return c.json(stats);
});

// Clear logs (admin only)
loggingApp.delete('/api/logs', async (c) => {
  // In production, this should check for admin authentication
  logger.clearLogs();
  return c.json({ message: 'Logs cleared' });
});

export { logger, loggingApp };
export type { LogEntry };

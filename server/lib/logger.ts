/**
 * Production-safe logging utility
 * Filters sensitive data and adjusts verbosity based on environment
 */

type LogLevel = 'error' | 'warn' | 'info' | 'debug';

interface LogContext {
  [key: string]: any;
}

// Sensitive data patterns to filter out
const SENSITIVE_PATTERNS = [
  /password/i,
  /token/i,
  /secret/i,
  /key/i,
  /auth/i,
  /session/i,
  /cookie/i,
  /authorization/i,
  /bearer/i,
  /api[_-]?key/i,
  /smtp[_-]?pass/i,
  /mailersend[_-]?api[_-]?key/i,
  /database[_-]?url/i,
  /connection[_-]?string/i,
  /private[_-]?key/i,
  /access[_-]?token/i,
  /refresh[_-]?token/i,
  /jwt[_-]?secret/i,
];

// Keys that contain sensitive data
const SENSITIVE_KEYS = new Set([
  'password',
  'token',
  'secret',
  'key',
  'auth',
  'session',
  'cookie',
  'authorization',
  'bearer',
  'api_key',
  'smtp_pass',
  'mailersend_api_key',
  'database_url',
  'connection_string',
  'private_key',
  'access_token',
  'refresh_token',
  'jwt_secret',
  'session_secret',
  'smtp_user',
  'smtp_pass',
  'apiKey',
  'secretKey',
  'accessToken',
  'refreshToken',
  'jwtSecret',
  'sessionSecret',
  'smtpUser',
  'smtpPass',
]);

/**
 * Sanitize an object by removing or masking sensitive data
 */
function sanitizeData(data: any): any {
  if (data === null || data === undefined) {
    return data;
  }

  if (typeof data === 'string') {
    // Check if the string contains sensitive patterns
    for (const pattern of SENSITIVE_PATTERNS) {
      if (pattern.test(data)) {
        // If it's a long string (likely a token/key), mask most of it
        if (data.length > 10) {
          return data.substring(0, 4) + '***' + data.substring(data.length - 4);
        }
        // If it's short, just replace with placeholder
        return '[FILTERED]';
      }
    }
    return data;
  }

  if (Array.isArray(data)) {
    return data.map(sanitizeData);
  }

  if (typeof data === 'object') {
    const sanitized: any = {};

    for (const [key, value] of Object.entries(data)) {
      // Check if key is sensitive
      if (SENSITIVE_KEYS.has(key.toLowerCase())) {
        if (typeof value === 'string' && value.length > 0) {
          // Mask sensitive values
          if (value.length > 10) {
            sanitized[key] =
              value.substring(0, 4) + '***' + value.substring(value.length - 4);
          } else {
            sanitized[key] = '[FILTERED]';
          }
        } else {
          sanitized[key] = '[FILTERED]';
        }
      } else {
        // Recursively sanitize nested objects
        sanitized[key] = sanitizeData(value);
      }
    }

    return sanitized;
  }

  return data;
}

/**
 * Format log message with timestamp and level
 */
function formatMessage(
  level: LogLevel,
  message: string,
  context?: LogContext
): string {
  const timestamp = new Date().toISOString();
  const levelUpper = level.toUpperCase();

  let formatted = `${timestamp} [${levelUpper}] ${message}`;

  if (context && Object.keys(context).length > 0) {
    const sanitizedContext = sanitizeData(context);
    formatted += ` | ${JSON.stringify(sanitizedContext)}`;
  }

  return formatted;
}

/**
 * Production-safe logger class
 */
class Logger {
  private isProduction: boolean;
  private logLevel: LogLevel;

  constructor() {
    this.isProduction = process.env.NODE_ENV === 'production';
    // In production, only log errors and warnings by default
    // In development, log everything
    this.logLevel = this.isProduction ? 'warn' : 'debug';
  }

  private shouldLog(level: LogLevel): boolean {
    const levels: LogLevel[] = ['error', 'warn', 'info', 'debug'];
    const currentLevelIndex = levels.indexOf(this.logLevel);
    const messageLevelIndex = levels.indexOf(level);

    return messageLevelIndex <= currentLevelIndex;
  }

  /**
   * Log error messages (always logged)
   */
  error(message: string, context?: LogContext): void {
    if (this.shouldLog('error')) {
      console.error(formatMessage('error', message, context));
    }
  }

  /**
   * Log warning messages
   */
  warn(message: string, context?: LogContext): void {
    if (this.shouldLog('warn')) {
      console.warn(formatMessage('warn', message, context));
    }
  }

  /**
   * Log info messages (filtered in production)
   */
  info(message: string, context?: LogContext): void {
    if (this.shouldLog('info')) {
      console.log(formatMessage('info', message, context));
    }
  }

  /**
   * Log debug messages (only in development)
   */
  debug(message: string, context?: LogContext): void {
    if (this.shouldLog('debug')) {
      console.log(formatMessage('debug', message, context));
    }
  }

  /**
   * Log HTTP requests (with sanitized data)
   */
  http(
    method: string,
    path: string,
    statusCode: number,
    duration: number,
    context?: LogContext
  ): void {
    const message = `${method} ${path} ${statusCode} ${duration}ms`;

    // In production, only log errors and slow requests
    if (this.isProduction) {
      if (statusCode >= 400 || duration > 5000) {
        this.warn(message, context);
      }
    } else {
      // In development, log all requests but limit context
      const limitedContext = context ? { ...context } : {};
      if (
        limitedContext.body &&
        typeof limitedContext.body === 'string' &&
        limitedContext.body.length > 200
      ) {
        limitedContext.body = limitedContext.body.substring(0, 200) + '...';
      }
      this.info(message, limitedContext);
    }
  }

  /**
   * Log authentication events (sanitized)
   */
  auth(message: string, context?: LogContext): void {
    // Always log auth events but sanitize heavily
    const sanitizedContext = context ? sanitizeData(context) : undefined;

    if (this.isProduction) {
      // In production, only log failures and important events
      if (
        message.includes('failed') ||
        message.includes('error') ||
        message.includes('suspicious')
      ) {
        this.warn(`AUTH: ${message}`, sanitizedContext);
      }
    } else {
      this.info(`AUTH: ${message}`, sanitizedContext);
    }
  }

  /**
   * Log email events (sanitized)
   */
  email(message: string, context?: LogContext): void {
    // Email logs are important but need sanitization
    const sanitizedContext = context ? sanitizeData(context) : undefined;

    if (this.isProduction) {
      // In production, only log failures
      if (message.includes('failed') || message.includes('error')) {
        this.error(`EMAIL: ${message}`, sanitizedContext);
      }
    } else {
      this.info(`EMAIL: ${message}`, sanitizedContext);
    }
  }

  /**
   * Log database operations (minimal in production)
   */
  db(message: string, context?: LogContext): void {
    if (this.isProduction) {
      // In production, only log errors
      if (message.includes('error') || message.includes('failed')) {
        this.error(`DB: ${message}`, context);
      }
    } else {
      this.debug(`DB: ${message}`, context);
    }
  }
}

// Export singleton instance
export const logger = new Logger();

// Export utility functions for backward compatibility
export function log(message: string): void {
  logger.info(message);
}

export { sanitizeData };

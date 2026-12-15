/**
 * Monitoring & Observability Middleware
 *
 * Tracks metrics, logs errors, and provides observability
 */

import { Context, MiddlewareHandler } from 'hono';

export interface MonitoringConfig {
  enableMetrics?: boolean;
  enableErrorTracking?: boolean;
  sentryDsn?: string;
  logLevel?: 'debug' | 'info' | 'warn' | 'error';
}

interface RequestMetrics {
  method: string;
  path: string;
  status: number;
  duration: number;
  timestamp: number;
  userId?: string;
  userRole?: string;
  ip?: string;
  userAgent?: string;
  error?: string;
}

/**
 * Enhanced Logger with structured logging
 */
export class Logger {
  private context: string;
  private level: string;

  constructor(context: string, level: string = 'info') {
    this.context = context;
    this.level = level;
  }

  private shouldLog(level: string): boolean {
    const levels = ['debug', 'info', 'warn', 'error'];
    return levels.indexOf(level) >= levels.indexOf(this.level);
  }

  private log(level: string, message: string, data?: any) {
    if (!this.shouldLog(level)) return;

    const logEntry = {
      timestamp: new Date().toISOString(),
      level: level.toUpperCase(),
      context: this.context,
      message,
      ...(data && { data }),
    };

    const emoji =
      {
        debug: '🔍',
        info: 'ℹ️',
        warn: '⚠️',
        error: '❌',
      }[level] || '';
  }

  debug(message: string, data?: any) {
    this.log('debug', message, data);
  }

  info(message: string, data?: any) {
    this.log('info', message, data);
  }

  warn(message: string, data?: any) {
    this.log('warn', message, data);
  }

  error(message: string, error?: any) {
    const errorData =
      error instanceof Error
        ? {
            name: error.name,
            message: error.message,
            stack: error.stack,
          }
        : error;
    this.log('error', message, errorData);
  }
}

/**
 * Monitoring Middleware
 *
 * @example
 * app.use('*', monitoring({
 *   enableMetrics: true,
 *   enableErrorTracking: true,
 *   logLevel: 'info'
 * }));
 */
export const monitoring = (
  config: MonitoringConfig = {}
): MiddlewareHandler => {
  const {
    enableMetrics = true,
    enableErrorTracking = true,
    logLevel = 'info',
  } = config;

  const logger = new Logger('monitoring', logLevel);

  return async (c, next) => {
    const startTime = Date.now();
    const requestId = crypto.randomUUID();

    // Store request ID in context
    c.set('requestId', requestId);

    // Get request info
    const method = c.req.method;
    const path = c.req.path;
    const ip =
      c.req.header('cf-connecting-ip') ||
      c.req.header('x-forwarded-for') ||
      'unknown';
    const userAgent = c.req.header('user-agent') || 'unknown';

    // Log incoming request
    logger.info('Incoming request', {
      requestId,
      method,
      path,
      ip,
      userAgent,
    });

    try {
      // Process request
      await next();

      const duration = Date.now() - startTime;
      const status = c.res.status;

      // Get user info if authenticated
      const user = c.get('user');

      // Collect metrics
      const metrics: RequestMetrics = {
        method,
        path,
        status,
        duration,
        timestamp: Date.now(),
        userId: user?.sub || user?.id,
        userRole: user?.role,
        ip,
        userAgent,
      };

      // Log based on status
      if (status >= 500) {
        logger.error('Server error', metrics);
      } else if (status >= 400) {
        logger.warn('Client error', metrics);
      } else if (status >= 300) {
        logger.info('Redirect', metrics);
      } else {
        logger.info('Success', metrics);
      }

      // Store metrics (could send to analytics service)
      if (enableMetrics) {
        await storeMetrics(c, metrics);
      }

      // Add custom headers
      c.res.headers.set('X-Request-ID', requestId);
      c.res.headers.set('X-Response-Time', `${duration}ms`);
    } catch (error) {
      const duration = Date.now() - startTime;

      logger.error('Request failed', {
        requestId,
        method,
        path,
        duration,
        error:
          error instanceof Error
            ? {
                name: error.name,
                message: error.message,
                stack: error.stack,
              }
            : error,
      });

      // Track error
      if (enableErrorTracking) {
        await trackError(c, error, { requestId, method, path, duration });
      }

      // Re-throw to let error handler deal with it
      throw error;
    }
  };
};

/**
 * Store metrics (implement based on your needs)
 */
async function storeMetrics(
  c: Context,
  metrics: RequestMetrics
): Promise<void> {
  // DISABLED KV Storage to avoid hitting free tier limits
  // Using console logging instead for monitoring
  try {
    // Log metrics to console for debugging
    if (metrics.duration > 1000) {
      // Only log slow requests (>1s)
      console.warn('⚠️ Slow request detected:', {
        path: metrics.path,
        method: metrics.method,
        duration: `${metrics.duration}ms`,
        status: metrics.status,
      });
    }

    // Option: Store critical metrics in Supabase for long-term analytics
    // const sb = createSupabaseClient(c.env.SUPABASE_URL, c.env.SUPABASE_ANON_KEY);
    // await sb.from('api_metrics').insert({
    //   path: metrics.path,
    //   method: metrics.method,
    //   duration: metrics.duration,
    //   status: metrics.status,
    //   timestamp: new Date(metrics.timestamp).toISOString(),
    // });
  } catch (error) {
    console.error('Failed to store metrics:', error);
  }

  // Option 3: Use Cloudflare Analytics Engine (recommended for production)
  // c.env.ANALYTICS?.writeDataPoint({
  //   indexes: [metrics.path],
  //   doubles: [metrics.duration],
  //   blobs: [metrics.method, metrics.status.toString()],
  // });
}

/**
 * Track errors (implement based on your needs)
 */
async function trackError(c: Context, error: any, context: any): Promise<void> {
  try {
    // Option 1: Log to console (basic)
    console.error('🔥 Error tracked:', {
      error:
        error instanceof Error
          ? {
              name: error.name,
              message: error.message,
              stack: error.stack,
            }
          : error,
      context,
    });

    // Option 2: Send to Sentry
    // const sentryDsn = c.env.SENTRY_DSN;
    // if (sentryDsn) {
    //   await fetch('https://sentry.io/api/.../store/', {
    //     method: 'POST',
    //     headers: {
    //       'Content-Type': 'application/json',
    //       'X-Sentry-Auth': `Sentry sentry_key=...`,
    //     },
    //     body: JSON.stringify({
    //       message: error.message,
    //       exception: { values: [{ type: error.name, value: error.message, stacktrace: error.stack }] },
    //       extra: context,
    //     }),
    //   });
    // }

    // Option 3: Store in database
    // const sb = supabase(c.env);
    // await sb.from('error_logs').insert({
    //   error_message: error.message,
    //   error_stack: error.stack,
    //   context: JSON.stringify(context),
    //   created_at: new Date().toISOString(),
    // });
  } catch (trackingError) {
    console.error('Failed to track error:', trackingError);
  }
}

/**
 * Health Check Endpoint
 */
export const healthCheck = async (c: Context) => {
  const startTime = Date.now();

  try {
    // Check database connectivity
    const dbStatus = await checkDatabase(c);

    // Check storage connectivity
    const storageStatus = await checkStorage(c);

    // Check KV connectivity
    const kvStatus = await checkKV(c);

    const duration = Date.now() - startTime;

    const allHealthy =
      dbStatus.healthy && storageStatus.healthy && kvStatus.healthy;

    return c.json(
      {
        status: allHealthy ? 'healthy' : 'degraded',
        timestamp: new Date().toISOString(),
        checks: {
          database: dbStatus,
          storage: storageStatus,
          kv: kvStatus,
        },
        responseTime: duration,
        version: c.env.VERSION || 'unknown',
      },
      allHealthy ? 200 : 503
    );
  } catch (error) {
    return c.json(
      {
        status: 'unhealthy',
        timestamp: new Date().toISOString(),
        error: error instanceof Error ? error.message : 'Unknown error',
      },
      503
    );
  }
};

/**
 * Check database connectivity
 */
async function checkDatabase(
  c: Context
): Promise<{ healthy: boolean; latency?: number; error?: string }> {
  const startTime = Date.now();
  try {
    // Simple query to check connectivity
    const response = await fetch(
      `${c.env.SUPABASE_URL}/rest/v1/users?select=id&limit=1`,
      {
        headers: {
          apikey: c.env.SUPABASE_ANON_KEY,
          Authorization: `Bearer ${c.env.SUPABASE_ANON_KEY}`,
        },
      }
    );

    const latency = Date.now() - startTime;
    return {
      healthy: response.ok,
      latency,
      error: response.ok ? undefined : `HTTP ${response.status}`,
    };
  } catch (error) {
    return {
      healthy: false,
      latency: Date.now() - startTime,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}

/**
 * Check storage connectivity
 */
async function checkStorage(
  c: Context
): Promise<{ healthy: boolean; error?: string }> {
  try {
    const bucket = c.env.UPLOADS_BUCKET as R2Bucket | undefined;
    if (!bucket) {
      return { healthy: false, error: 'Bucket not configured' };
    }

    // Try to list objects (lightweight operation)
    await bucket.list({ limit: 1 });
    return { healthy: true };
  } catch (error) {
    return {
      healthy: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}

/**
 * Check KV connectivity
 */
async function checkKV(
  c: Context
): Promise<{ healthy: boolean; error?: string }> {
  try {
    const kv = c.env.RATE_LIMIT as KVNamespace | undefined;
    if (!kv) {
      return { healthy: false, error: 'KV not configured' };
    }

    // Try to read a test key
    await kv.get('health-check');
    return { healthy: true };
  } catch (error) {
    return {
      healthy: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}

/**
 * Metrics Summary Endpoint (for dashboards)
 * DISABLED KV reads to avoid hitting limits
 */
export const getMetricsSummary = async (c: Context) => {
  try {
    // Return simple status instead of KV-based metrics
    return c.json({
      message: 'Metrics disabled to avoid KV limits',
      status: 'healthy',
      timestamp: new Date().toISOString(),
      note: 'Enable Cloudflare Analytics Engine for production metrics',
    });
  } catch (error) {
    return c.json(
      {
        error: error instanceof Error ? error.message : 'Unknown error',
      },
      500
    );
  }
};

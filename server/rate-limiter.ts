/**
 * Rate Limiter Middleware for Cloudflare Workers
 *
 * Prevents API abuse by limiting requests per IP address
 * Uses Cloudflare KV for distributed rate limiting
 */

import { Context, MiddlewareHandler } from 'hono';

export interface RateLimitConfig {
  windowMs: number; // Time window in milliseconds
  maxRequests: number; // Maximum requests per window
  skipSuccessfulRequests?: boolean; // Don't count successful requests
  keyGenerator?: (c: Context) => string; // Custom key generator
}

interface RateLimitEntry {
  count: number;
  resetTime: number;
}

/**
 * Get client identifier (IP address or custom key)
 */
const getClientKey = (
  c: Context,
  keyGenerator?: (c: Context) => string
): string => {
  if (keyGenerator) {
    return keyGenerator(c);
  }

  // Try to get real IP from Cloudflare headers
  const cfConnectingIp = c.req.header('cf-connecting-ip');
  const xForwardedFor = c.req.header('x-forwarded-for');
  const xRealIp = c.req.header('x-real-ip');

  const ip =
    cfConnectingIp || xForwardedFor?.split(',')[0] || xRealIp || 'unknown';
  return `ratelimit:${ip}`;
};

/**
 * Rate Limiter Middleware
 *
 * @example
 * // Global rate limit (100 requests per 15 minutes)
 * app.use('*', rateLimiter({ windowMs: 15 * 60 * 1000, maxRequests: 100 }));
 *
 * // Strict rate limit for auth endpoints (5 requests per minute)
 * app.use('/api/auth/*', rateLimiter({ windowMs: 60 * 1000, maxRequests: 5 }));
 *
 * // Per-user rate limit
 * app.use('/api/bugs', rateLimiter({
 *   windowMs: 60 * 1000,
 *   maxRequests: 30,
 *   keyGenerator: (c) => `user:${c.get('user')?.id || 'anonymous'}`
 * }));
 */
export const rateLimiter = (config: RateLimitConfig): MiddlewareHandler => {
  const {
    windowMs,
    maxRequests,
    skipSuccessfulRequests = false,
    keyGenerator,
  } = config;

  return async (c, next) => {
    const kv = c.env.RATE_LIMIT as KVNamespace | undefined;

    // Skip if KV not available (development mode)
    if (!kv) {
      console.warn('⚠️ Rate limiter: KV namespace not configured, skipping...');
      await next();
      return;
    }

    const clientKey = getClientKey(c, keyGenerator);
    const now = Date.now();

    try {
      // Get current rate limit data
      const data = await kv.get<RateLimitEntry>(clientKey, 'json');

      let entry: RateLimitEntry;

      if (!data || now > data.resetTime) {
        // New window or expired window
        entry = {
          count: 1,
          resetTime: now + windowMs,
        };
      } else {
        // Existing window
        entry = {
          count: data.count + 1,
          resetTime: data.resetTime,
        };
      }

      // Check if limit exceeded
      if (entry.count > maxRequests) {
        const resetIn = Math.ceil((entry.resetTime - now) / 1000);

        return c.json(
          {
            success: false,
            message: 'Too many requests. Please try again later.',
            error: 'Rate limit exceeded',
            retryAfter: resetIn,
          },
          429,
          {
            'Retry-After': resetIn.toString(),
            'X-RateLimit-Limit': maxRequests.toString(),
            'X-RateLimit-Remaining': '0',
            'X-RateLimit-Reset': entry.resetTime.toString(),
          }
        );
      }

      // Store updated count
      const ttl = Math.ceil((entry.resetTime - now) / 1000) + 10; // +10s buffer
      await kv.put(clientKey, JSON.stringify(entry), {
        expirationTtl: ttl,
      });

      // Process request
      await next();

      // If configured to skip successful requests, decrement counter
      if (skipSuccessfulRequests && c.res.status < 400) {
        const updatedEntry: RateLimitEntry = {
          count: Math.max(0, entry.count - 1),
          resetTime: entry.resetTime,
        };
        await kv.put(clientKey, JSON.stringify(updatedEntry), {
          expirationTtl: ttl,
        });
      }

      // Add rate limit headers to response
      const remaining = Math.max(0, maxRequests - entry.count);
      c.res.headers.set('X-RateLimit-Limit', maxRequests.toString());
      c.res.headers.set('X-RateLimit-Remaining', remaining.toString());
      c.res.headers.set('X-RateLimit-Reset', entry.resetTime.toString());
    } catch (error) {
      console.error('❌ Rate limiter error:', error);
      // Don't block request on rate limiter errors
      await next();
    }
  };
};

/**
 * Predefined rate limit configurations
 */
export const RateLimits = {
  // Very strict - for sensitive operations (login, password reset)
  // Updated: More lenient to prevent legitimate users from being blocked
  AUTH: {
    windowMs: 15 * 60 * 1000, // 15 minutes
    maxRequests: 20, // Increased from 10 to 20 (for testing and retry scenarios)
  },

  // Strict - for write operations (POST, PUT, DELETE)
  WRITE: {
    windowMs: 15 * 60 * 1000, // 15 minutes
    maxRequests: 50,
  },

  // Moderate - for read operations (GET)
  READ: {
    windowMs: 15 * 60 * 1000, // 15 minutes
    maxRequests: 200,
  },

  // Lenient - for public endpoints
  PUBLIC: {
    windowMs: 15 * 60 * 1000, // 15 minutes
    maxRequests: 100,
  },

  // Per-minute limits
  PER_MINUTE: {
    STRICT: {
      windowMs: 60 * 1000, // 1 minute
      maxRequests: 10,
    },
    MODERATE: {
      windowMs: 60 * 1000,
      maxRequests: 30,
    },
    LENIENT: {
      windowMs: 60 * 1000,
      maxRequests: 60,
    },
  },
};

/**
 * Clear rate limit for a specific key (admin function)
 */
export const clearRateLimit = async (
  kv: KVNamespace,
  clientKey: string
): Promise<boolean> => {
  try {
    await kv.delete(clientKey);
    return true;
  } catch (error) {
    console.error('Failed to clear rate limit:', error);
    return false;
  }
};

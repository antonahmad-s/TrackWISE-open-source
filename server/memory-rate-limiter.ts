/**
 * In-Memory Rate Limiter untuk Cloudflare Workers
 *
 * TIDAK menggunakan KV - GRATIS selamanya!
 *
 * Catatan: Rate limit per worker instance, bukan global.
 * Cocok untuk aplikasi kecil-menengah dengan traffic normal.
 */

import { Context, MiddlewareHandler } from 'hono';

export interface RateLimitConfig {
  windowMs: number; // Time window in milliseconds
  maxRequests: number; // Maximum requests per window
  skipSuccessfulRequests?: boolean;
  keyGenerator?: (c: Context) => string;
}

interface RateLimitEntry {
  count: number;
  resetTime: number;
}

// In-memory store (per worker instance)
const rateLimitStore = new Map<string, RateLimitEntry>();

// Cleanup expired entries every 5 minutes
let lastCleanup = Date.now();
const CLEANUP_INTERVAL = 5 * 60 * 1000; // 5 minutes

/**
 * Cleanup expired entries to prevent memory leak
 */
const cleanupExpired = () => {
  const now = Date.now();

  if (now - lastCleanup < CLEANUP_INTERVAL) {
    return; // Not time yet
  }

  // Use Array.from() to avoid downlevelIteration flag requirement
  const entries = Array.from(rateLimitStore.entries());
  for (const [key, entry] of entries) {
    if (now > entry.resetTime) {
      rateLimitStore.delete(key);
    }
  }

  lastCleanup = now;
};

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
 * In-Memory Rate Limiter Middleware
 *
 * KELEBIHAN:
 * - ✅ 100% GRATIS (tidak pakai KV)
 * - ✅ Sangat cepat (no network calls)
 * - ✅ Cocok untuk traffic normal
 *
 * KEKURANGAN:
 * - ⚠️ Per worker instance (bukan global)
 * - ⚠️ Reset saat worker restart
 *
 * @example
 * // Global rate limit (100 requests per 15 minutes)
 * app.use('*', memoryRateLimiter({ windowMs: 15 * 60 * 1000, maxRequests: 100 }));
 *
 * // Strict rate limit for auth endpoints (10 requests per 15 min)
 * app.use('/api/auth/*', memoryRateLimiter({ windowMs: 15 * 60 * 1000, maxRequests: 10 }));
 */
export const memoryRateLimiter = (
  config: RateLimitConfig
): MiddlewareHandler => {
  const {
    windowMs,
    maxRequests,
    skipSuccessfulRequests = false,
    keyGenerator,
  } = config;

  return async (c, next) => {
    // Periodic cleanup
    cleanupExpired();

    const clientKey = getClientKey(c, keyGenerator);
    const now = Date.now();

    // Get current rate limit data from memory
    let entry = rateLimitStore.get(clientKey);

    if (!entry || now > entry.resetTime) {
      // New window or expired window
      entry = {
        count: 1,
        resetTime: now + windowMs,
      };
    } else {
      // Existing window
      entry = {
        count: entry.count + 1,
        resetTime: entry.resetTime,
      };
    }

    // Check if limit exceeded
    if (entry.count > maxRequests) {
      const retryAfter = Math.ceil((entry.resetTime - now) / 1000);

      return c.json(
        {
          success: false,
          message: 'Too many requests. Please try again later.',
          retryAfter,
          limit: maxRequests,
          windowMs,
        },
        429,
        {
          'Retry-After': retryAfter.toString(),
          'X-RateLimit-Limit': maxRequests.toString(),
          'X-RateLimit-Remaining': '0',
          'X-RateLimit-Reset': new Date(entry.resetTime).toISOString(),
        }
      );
    }

    // Store updated entry in memory
    rateLimitStore.set(clientKey, entry);

    // Set rate limit headers
    c.header('X-RateLimit-Limit', maxRequests.toString());
    c.header(
      'X-RateLimit-Remaining',
      Math.max(0, maxRequests - entry.count).toString()
    );
    c.header('X-RateLimit-Reset', new Date(entry.resetTime).toISOString());

    // Process request
    await next();

    // If skipSuccessfulRequests is enabled and request was successful,
    // decrement the counter
    if (skipSuccessfulRequests && c.res.status < 400) {
      const currentEntry = rateLimitStore.get(clientKey);
      if (currentEntry) {
        currentEntry.count = Math.max(0, currentEntry.count - 1);
        rateLimitStore.set(clientKey, currentEntry);
      }
    }
  };
};

/**
 * Predefined rate limit configurations
 */
export const RateLimits = {
  // Very strict - for sensitive operations (login, password reset)
  AUTH: {
    windowMs: 15 * 60 * 1000, // 15 minutes
    maxRequests: 500, // Increased for heavy development/testing
  },

  // Strict - for write operations (POST, PUT, DELETE)
  WRITE: {
    windowMs: 15 * 60 * 1000, // 15 minutes
    maxRequests: 300,
  },

  // Moderate - for read operations (GET)
  READ: {
    windowMs: 15 * 60 * 1000, // 15 minutes
    maxRequests: 1000, // High limit for frequent reads
  },

  // Lenient - for public endpoints
  PUBLIC: {
    windowMs: 15 * 60 * 1000, // 15 minutes
    maxRequests: 1000, // High limit for public access
  },

  // API endpoints - for general API usage
  API: {
    windowMs: 1 * 60 * 1000, // 1 minute window
    maxRequests: 200, // 200 requests per minute
  },
};

/**
 * Clear rate limit for a specific client
 * Useful for testing or admin overrides
 */
export const clearRateLimit = (
  c: Context,
  keyGenerator?: (c: Context) => string
): void => {
  const clientKey = getClientKey(c, keyGenerator);
  rateLimitStore.delete(clientKey);
};

/**
 * Get current rate limit status for debugging
 */
export const getRateLimitStatus = (
  c: Context,
  keyGenerator?: (c: Context) => string
): RateLimitEntry | null => {
  const clientKey = getClientKey(c, keyGenerator);
  return rateLimitStore.get(clientKey) || null;
};

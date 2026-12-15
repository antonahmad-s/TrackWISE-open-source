// server/services/rate-limiter.ts - Rate Limiting Service for API Protection
export class RateLimiter {
  private static instance: RateLimiter;
  private limits: Map<
    string,
    { count: number; resetTime: number; blockedUntil?: number }
  >;

  constructor() {
    this.limits = new Map();
  }

  static getInstance(): RateLimiter {
    if (!RateLimiter.instance) {
      RateLimiter.instance = new RateLimiter();
    }
    return RateLimiter.instance;
  }

  /**
   * Check if request should be rate limited
   */
  checkRateLimit(
    identifier: string,
    maxRequests: number = 100,
    windowMs: number = 60000, // 1 minute
    blockDurationMs: number = 300000 // 5 minutes block
  ): {
    allowed: boolean;
    remaining: number;
    resetTime: number;
    blockedUntil?: number;
  } {
    const now = Date.now();
    const record = this.limits.get(identifier);

    // Check if currently blocked
    if (record?.blockedUntil && now < record.blockedUntil) {
      return {
        allowed: false,
        remaining: 0,
        resetTime: record.resetTime,
        blockedUntil: record.blockedUntil,
      };
    }

    // Reset or initialize record
    if (!record || now > record.resetTime) {
      this.limits.set(identifier, {
        count: 1,
        resetTime: now + windowMs,
      });
      return {
        allowed: true,
        remaining: maxRequests - 1,
        resetTime: now + windowMs,
      };
    }

    // Check if limit exceeded
    if (record.count >= maxRequests) {
      // Block the identifier
      const blockedUntil = now + blockDurationMs;
      this.limits.set(identifier, {
        ...record,
        blockedUntil,
      });

      return {
        allowed: false,
        remaining: 0,
        resetTime: record.resetTime,
        blockedUntil,
      };
    }

    // Increment counter
    record.count++;
    this.limits.set(identifier, record);

    return {
      allowed: true,
      remaining: maxRequests - record.count,
      resetTime: record.resetTime,
    };
  }

  /**
   * Get rate limit headers for response
   */
  getRateLimitHeaders(result: {
    remaining: number;
    resetTime: number;
    blockedUntil?: number;
  }) {
    const headers: Record<string, string> = {
      'X-RateLimit-Remaining': result.remaining.toString(),
      'X-RateLimit-Reset': Math.floor(result.resetTime / 1000).toString(),
    };

    if (result.blockedUntil) {
      headers['X-RateLimit-Blocked-Until'] = Math.floor(
        result.blockedUntil / 1000
      ).toString();
      headers['Retry-After'] = Math.ceil(
        (result.blockedUntil - Date.now()) / 1000
      ).toString();
    }

    return headers;
  }

  /**
   * Clean up expired records (call periodically)
   */
  cleanup(): void {
    const now = Date.now();
    for (const [key, record] of this.limits.entries()) {
      if (
        now > record.resetTime &&
        (!record.blockedUntil || now > record.blockedUntil)
      ) {
        this.limits.delete(key);
      }
    }
  }

  /**
   * Clear rate limit for a specific identifier (for testing/debugging)
   */
  clearLimit(identifier: string): void {
    this.limits.delete(identifier);
  }

  /**
   * Get rate limit configuration for different endpoints
   */
  getEndpointConfig(
    pathname: string,
    method: string
  ): { maxRequests: number; windowMs: number } {
    // Login endpoint - stricter limits for security
    if (pathname === '/api/auth/login' && method === 'POST') {
      return { maxRequests: 10, windowMs: 60000 }; // 10 login attempts per minute
    }

    // Other auth endpoints - more lenient
    if (pathname.startsWith('/api/auth/')) {
      return { maxRequests: 100, windowMs: 60000 }; // 100 requests per minute
    }

    // File upload endpoints
    if (
      pathname.startsWith('/api/upload') ||
      pathname.startsWith('/uploads/')
    ) {
      return { maxRequests: 30, windowMs: 60000 }; // 30 requests per minute
    }

    // Admin endpoints
    if (
      pathname.startsWith('/api/users') ||
      pathname.startsWith('/api/logs') ||
      pathname.startsWith('/api/backups') ||
      pathname.startsWith('/api/tests')
    ) {
      return { maxRequests: 50, windowMs: 60000 }; // 50 requests per minute
    }

    // API endpoints - generous limits for authenticated users
    if (pathname.startsWith('/api/')) {
      return { maxRequests: 200, windowMs: 60000 }; // 200 requests per minute
    }

    // Static assets - higher limits
    return { maxRequests: 500, windowMs: 60000 }; // 500 requests per minute
  }

  /**
   * Get client identifier from request
   */
  getClientIdentifier(request: Request): string {
    // Use IP address as primary identifier
    const ip =
      request.headers.get('cf-connecting-ip') ||
      request.headers.get('x-forwarded-for') ||
      request.headers.get('x-real-ip') ||
      'unknown';

    // For authenticated requests, also consider user ID
    const authHeader = request.headers.get('authorization');
    if (authHeader?.startsWith('Bearer ')) {
      const token = authHeader.substring(7);
      // Use a simple hash instead of btoa (which doesn't exist in Workers)
      const hash = Array.from(token.substring(0, 16))
        .reduce((acc, char) => acc + char.charCodeAt(0), 0)
        .toString(36);
      return `${ip}:${hash}`;
    }

    return ip;
  }
}

export const rateLimiter = RateLimiter.getInstance();

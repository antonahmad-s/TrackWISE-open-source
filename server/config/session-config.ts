/**
 * Production-Grade Session Configuration
 *
 * This configuration implements a secure refresh token pattern with:
 * - Short-lived access tokens (15 minutes) stored in memory
 * - Long-lived refresh tokens (30 min / 14 days) in HttpOnly cookies
 * - Automatic token rotation on every refresh
 * - Redis-based revocation for immediate logout
 */

export const SESSION_CONFIG = {
  // Access Token (short-lived, in memory only)
  accessToken: {
    expiry: 15 * 60, // 15 minutes
    storage: 'memory', // NEVER localStorage (XSS protection)
  },

  // Refresh Token (long-lived, HttpOnly cookie)
  refreshToken: {
    expiry: {
      default: 30 * 60, // 30 minutes without "Keep Me Signed In"
      rememberMe: 14 * 24 * 60 * 60, // 14 days with checkbox
    },
    storage: 'httpOnlyCookie',
    rotation: true, // CRITICAL: rotate on every use
  },

  // Idle timeout (separate from token expiry)
  idleTimeout: 30 * 60, // 30 minutes

  // Absolute session timeout
  absoluteTimeout: {
    default: 8 * 60 * 60, // 8 hours (regular session)
    rememberMe: 14 * 24 * 60 * 60, // 14 days (remember me)
  },

  // Warning before expiry
  warningPeriod: 2 * 60, // 2 minutes (more reasonable than 1 min)

  // Auto-refresh timing
  refreshBeforeExpiry: 2 * 60, // Refresh 2 minutes before access token expires

  // Security limits
  maxConcurrentSessions: 5, // Max sessions per user
  sessionFamilySize: 10, // Max refresh token chain length

  // Rate limiting
  rateLimit: {
    login: {
      maxAttempts: 5,
      windowMs: 5 * 60 * 1000, // 5 minutes
    },
    refresh: {
      maxAttempts: 60, // 1 per minute for 1 hour
      windowMs: 60 * 60 * 1000, // 1 hour
    },
  },
} as const;

/**
 * Secure Cookie Configuration
 *
 * Implements defense-in-depth cookie security:
 * - HttpOnly: Prevents JavaScript access (XSS protection)
 * - Secure: HTTPS only in production
 * - SameSite=Strict: CSRF protection
 * - Path=/api/auth: Limit scope to auth endpoints only
 */
export const SECURE_COOKIE_OPTIONS = {
  httpOnly: true, // Prevent JavaScript access (XSS protection)
  secure: process.env.NODE_ENV === 'production', // HTTPS only in production
  sameSite: 'strict' as const, // CSRF protection
  path: '/api/auth', // Limit scope to auth endpoints only
  domain: undefined, // Current domain only
} as const;

/**
 * Security Event Types
 */
export const SECURITY_EVENT_TYPES = {
  // Authentication events
  LOGIN_SUCCESS: 'LOGIN_SUCCESS',
  LOGIN_FAILURE: 'LOGIN_FAILURE',
  LOGIN_RATE_LIMIT_EXCEEDED: 'LOGIN_RATE_LIMIT_EXCEEDED',

  // Token events
  TOKEN_REFRESH_SUCCESS: 'TOKEN_REFRESH_SUCCESS',
  TOKEN_REFRESH_FAILURE: 'TOKEN_REFRESH_FAILURE',
  REFRESH_TOKEN_REUSE: 'REFRESH_TOKEN_REUSE', // CRITICAL: Possible token theft

  // Session events
  SESSION_CREATED: 'SESSION_CREATED',
  SESSION_REVOKED: 'SESSION_REVOKED',
  SESSION_EXPIRED_IDLE: 'SESSION_EXPIRED_IDLE',
  SESSION_EXPIRED_ABSOLUTE: 'SESSION_EXPIRED_ABSOLUTE',

  // Logout events
  LOGOUT_SUCCESS: 'LOGOUT_SUCCESS',
  LOGOUT_ALL_DEVICES: 'LOGOUT_ALL_DEVICES',

  // Security violations
  IP_CHANGE_ON_REFRESH: 'IP_CHANGE_ON_REFRESH',
  INVALID_TOKEN_USED: 'INVALID_TOKEN_USED',
  REVOKED_TOKEN_USED: 'REVOKED_TOKEN_USED',
  TOKEN_FAMILY_SIZE_EXCEEDED: 'TOKEN_FAMILY_SIZE_EXCEEDED',
} as const;

/**
 * Security Event Severity Levels
 */
export const SECURITY_SEVERITY = {
  LOW: 'low',
  MEDIUM: 'medium',
  HIGH: 'high',
  CRITICAL: 'critical',
} as const;

export type SecurityEventType = keyof typeof SECURITY_EVENT_TYPES;
export type SecuritySeverity =
  (typeof SECURITY_SEVERITY)[keyof typeof SECURITY_SEVERITY];

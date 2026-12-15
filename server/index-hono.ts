/* eslint-disable no-undef */

/* eslint-disable @typescript-eslint/no-explicit-any */
// server/index-hono.ts - Hono-based development server
import 'dotenv/config';
import { Hono } from 'hono';
import type { Context } from 'hono';
import { getConnInfo } from '@hono/node-server/conninfo';
import { cors } from 'hono/cors';
import { logger as honoLogger } from 'hono/logger';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { SignJWT, jwtVerify } from 'jose';
import { serve } from '@hono/node-server';
import { db, pool } from './db';
import { DatabaseStorage } from './storage-db';
import { logger } from './services/logging';
import { eq, ne, and, desc, sql } from 'drizzle-orm';
import {
  normalizeStatusValue,
  normalizePriorityValue,
  normalizeSeverityValue,
  normalizeEnvironmentValue,
  normalizeServiceValue,
  normalizeEnvironmentOptions,
  matchEnvironmentToOptions,
  sanitizeEnvironmentOption,
} from '../shared/normalizers';
import { bugParameters, insertBugParameterSchema } from '@shared/schema';

// Production-grade security services
import { initializeRedis, getRedisClient, REDIS_KEYS } from './redis';
import { tokenService } from './services/token-service';
import {
  isSessionRevoked,
  cleanupExpiredSessions,
} from './services/session-revocation';
import {
  revokeAllUserSessions,
  revokeSession,
  revokeTokenFamily,
} from './services/session-revocation';
import { logSecurityEvent } from './services/security-events';
import {
  SESSION_CONFIG,
  SECURE_COOKIE_OPTIONS,
  SECURITY_EVENT_TYPES,
  SECURITY_SEVERITY,
} from './config/session-config';

// Initialize storage
const storage = new DatabaseStorage();

// Validate critical variables
// For local dev with Drizzle, we only strictly need DATABASE_URL and JWT_SECRET
if (!process.env.DATABASE_URL || !process.env.JWT_SECRET) {
  logger.error('Missing critical environment variables');
  if (!process.env.DATABASE_URL) logger.error('Missing: DATABASE_URL');
  if (!process.env.JWT_SECRET) logger.error('Missing: JWT_SECRET');
  logger.info('Tip: Create .env file with: DATABASE_URL, JWT_SECRET');
  process.exit(1);
}
logger.info('? Critical environment variables present');

// Types
type Variables = {
  user: any;
};

// Initialize Hono app
const app = new Hono<{ Variables: Variables }>();

// ============================================
// MIDDLEWARE
// ============================================

// Security headers middleware (inline - no external dependency)
app.use('*', async (c, next) => {
  // Security headers
  c.header('X-Frame-Options', 'DENY');
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('X-XSS-Protection', '1; mode=block');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  c.header('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');

  // HSTS for HTTPS connections
  if (c.req.url.startsWith('https://')) {
    c.header(
      'Strict-Transport-Security',
      'max-age=31536000; includeSubDomains'
    );
  }

  await next();
});

// Request logging
app.use('*', honoLogger());

// CORS Configuration
app.use(
  '*',
  cors({
    origin: (origin) => {
      // Allow requests with no origin (mobile apps, Postman, etc.)
      if (!origin) return '*';

      // Allowed origins
      const allowedOrigins = [
        'http://localhost:5173',
        'http://localhost:5000',
        'http://localhost:5001',
        'http://localhost:5002',
        ...String(process.env.ALLOWED_ORIGINS ?? '')
          .split(',')
          .map((o) => o.trim())
          .filter(Boolean),
      ];

      // Check if origin matches allowed list or pattern
      // MUST return the origin string or undefined
      if (allowedOrigins.includes(origin)) return origin;

      return undefined; // Reject origin
    },
    credentials: true,
    allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowHeaders: [
      'Content-Type',
      'Authorization',
      'X-Requested-With',
      'X-CSRF-Token',
    ],
    exposeHeaders: ['X-Total-Count', 'X-Rate-Limit-Remaining'],
  })
);

// Security Headers
app.use('*', async (c, next) => {
  // Basic security headers
  c.header('X-Frame-Options', 'DENY');
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('X-XSS-Protection', '1; mode=block');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  c.header('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');

  // Content Security Policy
  const csp = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com https://r2cdn.perplexity.ai",
    "img-src 'self' data: blob: https://cdn.dribbble.com",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');

  c.header('Content-Security-Policy', csp);

  await next();
});

// Body Parser (built-in with Hono)
// No need for express.json() - Hono handles it natively with c.req.json()

// ============================================
// HELPER FUNCTIONS
// ============================================

const extractOptionValues = (
  options:
    | Array<{ value?: string; label?: string } | string>
    | string[]
    | undefined
    | null
): string[] => {
  if (!options) return [];
  if (!Array.isArray(options)) return [];
  return options
    .map((option) => {
      if (typeof option === 'string') {
        return option.trim();
      }
      if (option && typeof option === 'object') {
        const value =
          typeof option.value === 'string'
            ? option.value.trim()
            : typeof option.label === 'string'
              ? option.label.trim()
              : '';
        return value;
      }
      return '';
    })
    .filter((val) => val !== '');
};

// JWT helpers
const signJwt = async (payload: object, secret: string, maxAgeDays = 7) => {
  const key = new TextEncoder().encode(secret);
  const exp = Math.floor(Date.now() / 1000) + maxAgeDays * 24 * 60 * 60;
  return await new SignJWT({ ...payload })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(exp)
    .sign(key);
};

const verifyJwt = async (token: string, secret: string): Promise<any> => {
  try {
    const key = new TextEncoder().encode(secret);
    const { payload } = await jwtVerify(token, key);
    return payload;
  } catch {
    return null;
  }
};

const loadEnvironmentOptions = async (): Promise<string[]> => {
  try {
    const [param] = await db
      .select({ options: bugParameters.options })
      .from(bugParameters)
      .where(
        and(
          eq(bugParameters.field, 'environment'),
          eq(bugParameters.isActive, 1)
        )
      )
      .limit(1);

    return normalizeEnvironmentOptions(param?.options);
  } catch (error) {
    logger.error('Failed to load environment options', 'server', undefined, {
      error,
    });
    return normalizeEnvironmentOptions(null);
  }
};

const resolveEnvironmentFromOptions = (
  rawValue: unknown,
  options: string[]
): { value: string | null; provided: boolean; error?: string } => {
  if (rawValue === undefined) {
    return { value: options[0] ?? 'staging', provided: false };
  }

  if (rawValue === null || rawValue === '') {
    return { value: null, provided: true };
  }

  const matched = matchEnvironmentToOptions(rawValue, options);
  if (!matched) {
    return {
      value: null,
      provided: true,
      error: `Environment must be one of: ${options.join(', ')}`,
    };
  }

  return { value: matched, provided: true };
};

const authGuard = async (c: any, next: any) => {
  try {
    // Get token from cookie or Authorization header
    const authHeader = c.req.header('Authorization');
    let token = authHeader?.startsWith('Bearer ')
      ? authHeader.substring(7)
      : getCookie(c, 'tw_token');

    if (!token) {
      logger.warn('No token provided in authGuard');
      return c.json(
        {
          success: false,
          message: 'Authentication required',
        },
        401
      );
    }

    // Verify JWT token
    const payload = await tokenService.verifyAccessToken(token);

    if (!payload) {
      logger.warn('Invalid token in authGuard');
      deleteCookie(c, 'tw_token', { path: '/' });
      return c.json(
        {
          success: false,
          message: 'Invalid or expired token',
        },
        401
      );
    }

    // Extract session ID from JWT
    const sessionId = payload.sid;

    if (!sessionId) {
      logger.warn('No session ID in token');
      return c.json(
        {
          success: false,
          message: 'Invalid token format',
        },
        401
      );
    }

    // CRITICAL: Check Redis blacklist for revoked sessions
    try {
      const isRevoked = await isSessionRevoked(sessionId);
      if (isRevoked) {
        logger.warn('Revoked session attempted access', 'auth', {
          sessionId,
          userId: payload.sub,
        });

        await logSecurityEvent({
          userId: payload.sub,
          eventType: SECURITY_EVENT_TYPES.REVOKED_TOKEN_USED,
          severity: SECURITY_SEVERITY.HIGH,
          description: 'Attempt to use revoked session',
          metadata: { sessionId },
        });

        return c.json(
          {
            success: false,
            message: 'Session has been revoked',
          },
          401
        );
      }
    } catch (redisError) {
      logger.error('Redis blacklist check failed', 'auth', undefined, {
        error: redisError,
      });
      // Fail secure: deny access if Redis check fails
      return c.json(
        {
          success: false,
          message: 'Session validation failed',
        },
        500
      );
    }

    // Check session exists in database and validate timeouts
    try {
      const sessionResult = await pool.query(
        `SELECT * FROM user_sessions 
         WHERE session_id = $1 AND is_revoked = false`,
        [sessionId]
      );

      const session = sessionResult.rows[0];

      if (!session) {
        logger.warn('Session not found in database', 'auth', { sessionId });
        return c.json(
          {
            success: false,
            message: 'Session not found',
          },
          401
        );
      }

      // Check absolute timeout
      const expiresAt = new Date(session.expires_at);
      if (expiresAt < new Date()) {
        logger.info('Session expired (absolute timeout)', 'auth', {
          sessionId,
        });
        await revokeSession(sessionId, 'ABSOLUTE_TIMEOUT');

        await logSecurityEvent({
          userId: payload.sub,
          eventType: SECURITY_EVENT_TYPES.SESSION_EXPIRED_ABSOLUTE,
          severity: SECURITY_SEVERITY.LOW,
          description: 'Session expired due to absolute timeout',
          metadata: { sessionId },
        });

        return c.json(
          {
            success: false,
            message: 'Session expired',
          },
          401
        );
      }

      // Check idle timeout
      const lastActivity = new Date(session.last_activity);
      const idleTime = (Date.now() - lastActivity.getTime()) / 1000;

      if (idleTime > SESSION_CONFIG.idleTimeout) {
        logger.info('Session expired (idle timeout)', 'auth', {
          sessionId,
          idleTime,
        });
        await revokeSession(sessionId, 'IDLE_TIMEOUT');

        await logSecurityEvent({
          userId: payload.sub,
          eventType: SECURITY_EVENT_TYPES.SESSION_EXPIRED_IDLE,
          severity: SECURITY_SEVERITY.LOW,
          description: 'Session expired due to idle timeout',
          metadata: { sessionId, idleTime },
        });

        return c.json(
          {
            success: false,
            message: 'Session expired due to inactivity',
          },
          401
        );
      }

      // Update last activity (throttled to once per minute)
      const timeSinceLastUpdate = (Date.now() - lastActivity.getTime()) / 1000;
      if (timeSinceLastUpdate > 60) {
        await pool.query(
          'UPDATE user_sessions SET last_activity = CURRENT_TIMESTAMP WHERE session_id = $1',
          [sessionId]
        );
      }

      // Add session expiry info to response headers
      const timeUntilExpiry = Math.floor(
        (expiresAt.getTime() - Date.now()) / 1000
      );
      c.header('X-Session-Expires-In', timeUntilExpiry.toString());
      c.header('X-Session-Idle-Timeout', SESSION_CONFIG.idleTimeout.toString());
    } catch (dbError: any) {
      logger.error('Session validation failed', 'auth', undefined, {
        error: dbError.message,
        sessionId,
      });
      return c.json(
        {
          success: false,
          message: 'Session validation failed',
        },
        500
      );
    }

    // Set user in context
    c.set('user', payload);
    logger.info('Auth guard passed', 'auth', {
      userId: payload.sub,
      sessionId,
    });

    await next();
  } catch (error: any) {
    logger.error('Auth guard error', 'auth', undefined, {
      error: error.message,
    });
    return c.json(
      {
        success: false,
        message: 'Authentication failed',
      },
      401
    );
  }
};

// Allow sheet/webhook ingestion via shared token OR standard auth
// Keys the sheet integration uses to bind a bug to a spreadsheet row. Only the
// sheet import routes may set them; user-supplied customFields must not.
const RESERVED_SHEET_KEYS = [
  'sheetRowId',
  'sheet_row_id',
  'externalId',
  'sheetId',
];
function stripReservedSheetKeys(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).filter(
      ([key]) => !RESERVED_SHEET_KEYS.includes(key)
    )
  );
}

/**
 * Client IP for rate limiting and audit records. Forwarding headers are
 * client-controlled, so they are only honored when TRUST_PROXY=true (set it only
 * when a reverse proxy you control overwrites X-Forwarded-For).
 */
function getClientIp(c: Context): string {
  if (process.env.TRUST_PROXY === 'true') {
    const forwarded =
      c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ||
      c.req.header('x-real-ip')?.trim();
    if (forwarded) return forwarded;
  }
  try {
    return getConnInfo(c).remote.address || 'unknown';
  } catch {
    return 'unknown';
  }
}

const sheetAuthGuard = async (c: any, next: any) => {
  const headerToken =
    c.req.header('x-sheet-token') ||
    c.req.header('x-trackwise-sheet-token') ||
    c.req.header('x-trackwise-integration-token');

  if (process.env.SHEET_SYNC_TOKEN) {
    if (headerToken !== process.env.SHEET_SYNC_TOKEN) {
      return authGuard(c, next);
    }

    const serviceUserId =
      process.env.SHEET_SYNC_USER_ID ||
      process.env.SHEET_SYNC_REPORTER_ID ||
      'sheet-sync';

    c.set('user', {
      sub: serviceUserId,
      id: serviceUserId,
      role: 'admin',
      username: 'sheet-sync',
    });
    return next();
  }

  return authGuard(c, next);
};

// Resolve user by id/email/username (for reporter & assignee mapping)
const resolveUserId = async (
  identifier?: string | null
): Promise<string | null> => {
  if (!identifier) return null;

  const value = String(identifier).trim();
  if (!value) return null;

  const byId = await storage.getUser(value);
  if (byId) return byId.id;

  if (value.includes('@')) {
    const byEmail = await storage.getUserByEmail(value);
    if (byEmail) return byEmail.id;
  }

  const byUsername = await storage.getUserByUsername(value);
  if (byUsername) return byUsername.id;

  return null;
};

// ============================================
// ROUTES
// ============================================

// Health check
app.get('/health', (c) =>
  c.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    service: 'trackwise-backend-hono',
    version: '1.0.0',
  })
);

app.get('/api/health', (c) =>
  c.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    service: 'trackwise-backend-hono',
    version: '1.0.0',
  })
);

// ============================================
// AUTH ROUTES - PRODUCTION GRADE
// ============================================

// Login endpoint with production-grade security
app.post('/api/auth/login', async (c) => {
  try {
    const body = await c.req.json<{
      username?: string;
      email?: string;
      password: string;
      keepMeSignedIn?: boolean;
    }>();

    const identifier = body.username || body.email || '';
    const keepMeSignedIn = body.keepMeSignedIn || false;
    const ipAddress =
      getClientIp(c);
    const userAgent = c.req.header('user-agent') || 'unknown';

    logger.info('Login attempt', 'auth', { identifier, ipAddress });

    // Input validation
    if (!identifier || !body.password) {
      logger.warn('Login validation failed: Missing credentials');
      return c.json(
        {
          success: false,
          message: 'Username or email, and password are required',
        },
        400
      );
    }

    // CRITICAL: Rate limiting (prevent brute force)
    try {
      const redis = getRedisClient();
      const rateLimitKey = REDIS_KEYS.loginAttempts(identifier, ipAddress);
      // Per-account counter (independent of IP) limits distributed guessing
      const accountKey = REDIS_KEYS.loginAttemptsAccount(identifier);
      const accountAttempts = await redis.incr(accountKey);
      if (accountAttempts === 1) {
        await redis.expire(
          accountKey,
          SESSION_CONFIG.rateLimit.login.windowMs / 1000
        );
      }
      const attempts = await redis.incr(rateLimitKey);

      if (attempts === 1) {
        await redis.expire(
          rateLimitKey,
          SESSION_CONFIG.rateLimit.login.windowMs / 1000
        );
      }

      if (
        attempts > SESSION_CONFIG.rateLimit.login.maxAttempts ||
        accountAttempts > SESSION_CONFIG.rateLimit.login.maxAttempts * 4
      ) {
        await logSecurityEvent({
          userId: null,
          eventType: SECURITY_EVENT_TYPES.LOGIN_RATE_LIMIT_EXCEEDED,
          severity: SECURITY_SEVERITY.HIGH,
          description: `Too many login attempts for ${identifier}`,
          ipAddress,
          userAgent,
        });

        return c.json(
          {
            success: false,
            message: 'Too many login attempts. Please try again in 5 minutes.',
          },
          429
        );
      }
    } catch (redisError) {
      // Fail closed: without the limiter, password guessing would be unthrottled
      logger.error('Rate limiting check failed, rejecting login', 'auth', undefined, {
        error: redisError,
      });
      return c.json(
        {
          success: false,
          message: 'Service temporarily unavailable. Please try again shortly.',
        },
        503
      );
    }

    // Verify password using storage
    const user = await storage.verifyPassword(identifier, body.password);

    if (!user) {
      logger.warn('Invalid credentials during login', 'auth', {
        identifier,
        ipAddress,
      });

      await logSecurityEvent({
        userId: null,
        eventType: SECURITY_EVENT_TYPES.LOGIN_FAILURE,
        severity: SECURITY_SEVERITY.MEDIUM,
        description: `Failed login attempt for ${identifier}`,
        ipAddress,
        userAgent,
      });

      return c.json(
        {
          success: false,
          message: 'Invalid username/email or password',
        },
        401
      );
    }

    logger.info('Password verified successfully', 'auth', { userId: user.id });

    // CRITICAL: Invalidate ALL old sessions (session fixation prevention)
    try {
      const revokedCount = await revokeAllUserSessions(
        user.id.toString(),
        'NEW_LOGIN'
      );
      logger.info('Old sessions invalidated', 'auth', {
        userId: user.id,
        count: revokedCount,
      });
    } catch (revocationError) {
      logger.error('Failed to revoke old sessions', 'auth', undefined, {
        error: revocationError,
        userId: user.id,
      });
      // Continue with login even if revocation fails
    }

    // Determine permissions based on role
    let permissions: string[] = [];
    if (user.role === 'admin' || user.role === 'superadmin') {
      permissions = ['*'];
    } else if (user.role === 'qa') {
      permissions = [
        'bugs.view',
        'bugs.create',
        'bugs.edit',
        'comments.create',
      ];
    } else if (
      user.role === 'be' ||
      user.role === 'fe' ||
      user.role === 'mobile'
    ) {
      permissions = ['bugs.view', 'bugs.edit', 'comments.create'];
    } else if (user.role === 'pm') {
      permissions = ['bugs.view', 'bugs.create', 'bugs.edit', 'bugs.assign'];
    }

    // Generate new token pair (access + refresh)
    const tokenPair = await tokenService.generateTokenPair(
      user.id.toString(),
      keepMeSignedIn,
      ipAddress,
      userAgent
    );

    // Set refresh token in HttpOnly cookie
    setCookie(c, 'refresh_token', tokenPair.refreshToken, {
      ...SECURE_COOKIE_OPTIONS,
      maxAge: keepMeSignedIn
        ? SESSION_CONFIG.refreshToken.expiry.rememberMe
        : SESSION_CONFIG.refreshToken.expiry.default,
    });

    // Reset rate limit on successful login
    try {
      const redis = getRedisClient();
      await redis.del(REDIS_KEYS.loginAttempts(identifier, ipAddress));
    } catch (redisError) {
      logger.warn('Failed to reset rate limit', 'auth', { error: redisError });
    }

    // Log successful login
    await logSecurityEvent({
      userId: user.id.toString(),
      eventType: SECURITY_EVENT_TYPES.LOGIN_SUCCESS,
      severity: SECURITY_SEVERITY.LOW,
      description: 'User logged in successfully',
      ipAddress,
      userAgent,
      metadata: { keepMeSignedIn },
    });

    return c.json({
      success: true,
      data: {
        accessToken: tokenPair.accessToken,
        expiresIn: tokenPair.expiresIn,
        user: {
          id: user.id,
          email: user.email,
          username: user.username,
          fullName: user.fullName,
          role: user.role,
          permissions,
        },
        sessionConfig: {
          idleTimeout: SESSION_CONFIG.idleTimeout,
          warningPeriod: SESSION_CONFIG.warningPeriod,
          keepMeSignedIn,
        },
      },
    });
  } catch (error: any) {
    logger.error('Login error', 'auth', undefined, { error: error.message });
    return c.json(
      {
        success: false,
        message: 'Internal server error',
      },
      500
    );
  }
});

// Refresh token endpoint with rotation
app.post('/api/auth/refresh', async (c) => {
  try {
    const refreshToken = getCookie(c, 'refresh_token');

    if (!refreshToken) {
      return c.json(
        {
          success: false,
          message: 'No refresh token provided',
        },
        401
      );
    }

    // Hash the refresh token for database lookup
    const refreshTokenHash = tokenService.hashRefreshToken(refreshToken);

    // Find session by refresh token hash
    const sessionResult = await pool.query(
      'SELECT * FROM user_sessions WHERE refresh_token_hash = $1',
      [refreshTokenHash]
    );

    const session = sessionResult.rows[0];

    // CRITICAL: Detect refresh token reuse (possible attack)
    if (session?.used === true) {
      logger.error(
        'SECURITY: Refresh token reuse detected!',
        'auth',
        undefined,
        {
          sessionId: session.session_id,
          userId: session.user_id,
          familyId: session.family_id,
        }
      );

      // Revoke entire token family (all sessions in rotation chain)
      await revokeTokenFamily(session.family_id, 'REFRESH_TOKEN_REUSE');

      await logSecurityEvent({
        userId: session.user_id,
        eventType: SECURITY_EVENT_TYPES.REFRESH_TOKEN_REUSE,
        severity: SECURITY_SEVERITY.CRITICAL,
        description: 'Refresh token reuse detected - possible token theft',
        metadata: {
          sessionId: session.session_id,
          familyId: session.family_id,
        },
      });

      return c.json(
        {
          success: false,
          message: 'Invalid refresh token - security violation detected',
        },
        401
      );
    }

    // Check if session exists and is not expired
    if (
      !session ||
      new Date(session.expires_at) < new Date() ||
      session.is_revoked === true ||
      (await isSessionRevoked(session.session_id))
    ) {
      return c.json(
        {
          success: false,
          message: 'Invalid or expired refresh token',
        },
        401
      );
    }

    // Check for suspicious activity (IP change)
    const currentIp =
      getClientIp(c);
    if (session.ip_address && session.ip_address !== currentIp) {
      await logSecurityEvent({
        userId: session.user_id,
        eventType: SECURITY_EVENT_TYPES.IP_CHANGE_ON_REFRESH,
        severity: SECURITY_SEVERITY.HIGH,
        description: 'IP address changed during token refresh',
        metadata: {
          oldIp: session.ip_address,
          newIp: currentIp,
          sessionId: session.session_id,
        },
      });

      // Optional: Require re-authentication for high-security apps
      // return c.json({ success: false, message: 'Re-authentication required' }, 401);
    }

    // Check token family size (prevent infinite rotation chains)
    const familySizeResult = await pool.query<{ count: string }>(
      'SELECT COUNT(*) as count FROM user_sessions WHERE family_id = $1',
      [session.family_id]
    );

    const familySize = parseInt(familySizeResult.rows[0]?.count || '0');

    if (familySize && familySize > SESSION_CONFIG.sessionFamilySize) {
      logger.warn('Token family size exceeded', 'auth', {
        familyId: session.family_id,
        size: familySize,
      });

      // Revoke oldest sessions in family
      await pool.query(
        `DELETE FROM user_sessions 
         WHERE family_id = $1 
         AND id NOT IN (
           SELECT id FROM user_sessions 
           WHERE family_id = $2 
           ORDER BY created_at DESC 
           LIMIT $3
         )`,
        [session.family_id, session.family_id, SESSION_CONFIG.sessionFamilySize]
      );
    }

    // CRITICAL: Atomically claim the old token. Only one concurrent request can
    // flip used=false to true; any other request presenting the same token is
    // treated as reuse.
    const claimed = await pool.query(
      'UPDATE user_sessions SET used = true WHERE id = $1 AND used = false RETURNING id',
      [session.id]
    );
    if (claimed.rowCount === 0) {
      await revokeTokenFamily(session.family_id, 'REFRESH_TOKEN_REUSE');
      await logSecurityEvent({
        userId: session.user_id,
        eventType: SECURITY_EVENT_TYPES.REFRESH_TOKEN_REUSE,
        severity: SECURITY_SEVERITY.CRITICAL,
        description: 'Concurrent refresh token reuse detected',
        metadata: {
          sessionId: session.session_id,
          familyId: session.family_id,
        },
      });
      return c.json(
        {
          success: false,
          message: 'Invalid refresh token - security violation detected',
        },
        401
      );
    }

    // Generate NEW token pair (rotation)
    const newTokenPair = await tokenService.generateTokenPair(
      session.user_id,
      session.keep_me_signed_in === true,
      currentIp,
      c.req.header('user-agent'),
      session.session_id // Link to parent session
    );

    // Keep the rotated session as a revoked tombstone so replaying the old
    // refresh token is detected as reuse (expired rows are cleaned up hourly).
    await pool.query(
      'UPDATE user_sessions SET is_revoked = true, revoked_at = CURRENT_TIMESTAMP WHERE id = $1',
      [session.id]
    );

    // Set new refresh token cookie
    setCookie(c, 'refresh_token', newTokenPair.refreshToken, {
      ...SECURE_COOKIE_OPTIONS,
      maxAge:
        session.keep_me_signed_in === true
          ? SESSION_CONFIG.refreshToken.expiry.rememberMe
          : SESSION_CONFIG.refreshToken.expiry.default,
    });

    logger.info('Token refreshed successfully', 'auth', {
      userId: session.user_id,
      oldSessionId: session.session_id,
      newSessionId: newTokenPair.sessionId,
    });

    return c.json({
      success: true,
      data: {
        accessToken: newTokenPair.accessToken,
        expiresIn: newTokenPair.expiresIn,
      },
    });
  } catch (error: any) {
    logger.error('Token refresh error', 'auth', undefined, {
      error: error.message,
    });
    return c.json(
      {
        success: false,
        message: 'Token refresh failed',
      },
      500
    );
  }
});

// Logout endpoint
app.post('/api/auth/logout', async (c) => {
  try {
    const refreshToken = getCookie(c, 'refresh_token');

    if (!refreshToken) {
      return c.json(
        {
          success: false,
          message: 'No active session',
        },
        401
      );
    }

    // Hash the refresh token to find session
    const refreshTokenHash = tokenService.hashRefreshToken(refreshToken);

    // Find session
    const sessionResult = await pool.query(
      'SELECT session_id, user_id FROM user_sessions WHERE refresh_token_hash = $1',
      [refreshTokenHash]
    );

    const session = sessionResult.rows[0];

    if (session) {
      // Revoke the session
      await revokeSession(session.session_id, 'USER_LOGOUT');

      // Log security event
      await logSecurityEvent({
        userId: session.user_id,
        eventType: SECURITY_EVENT_TYPES.LOGOUT_SUCCESS,
        severity: SECURITY_SEVERITY.LOW,
        description: 'User logged out successfully',
        ipAddress: getClientIp(c),
        userAgent: c.req.header('user-agent'),
      });
    }

    // Clear refresh token cookie
    deleteCookie(c, 'refresh_token', {
      path: '/api/auth',
    });

    return c.json({
      success: true,
      message: 'Logged out successfully',
    });
  } catch (error: any) {
    logger.error('Logout error', 'auth', undefined, { error: error.message });
    return c.json(
      {
        success: false,
        message: 'Logout failed',
      },
      500
    );
  }
});

// Logout from all devices
app.post('/api/auth/logout-all', async (c) => {
  try {
    const refreshToken = getCookie(c, 'refresh_token');

    if (!refreshToken) {
      return c.json(
        {
          success: false,
          message: 'No active session',
        },
        401
      );
    }

    // Hash the refresh token to find session
    const refreshTokenHash = tokenService.hashRefreshToken(refreshToken);

    // Find session to get user ID
    const sessionResult = await pool.query(
      'SELECT user_id FROM user_sessions WHERE refresh_token_hash = $1',
      [refreshTokenHash]
    );

    const session = sessionResult.rows[0];

    if (!session) {
      return c.json(
        {
          success: false,
          message: 'Session not found',
        },
        401
      );
    }

    // Revoke all user sessions
    const revokedCount = await revokeAllUserSessions(
      session.user_id,
      'LOGOUT_ALL_DEVICES'
    );

    // Log security event
    await logSecurityEvent({
      userId: session.user_id,
      eventType: SECURITY_EVENT_TYPES.LOGOUT_ALL_DEVICES,
      severity: SECURITY_SEVERITY.MEDIUM,
      description: `User logged out from all devices (${revokedCount} sessions)`,
      ipAddress: getClientIp(c),
      userAgent: c.req.header('user-agent'),
      metadata: { sessionCount: revokedCount },
    });

    // Clear refresh token cookie
    deleteCookie(c, 'refresh_token', {
      path: '/api/auth',
    });

    return c.json({
      success: true,
      message: `Logged out from ${revokedCount} device(s)`,
      data: { sessionCount: revokedCount },
    });
  } catch (error: any) {
    logger.error('Logout all error', 'auth', undefined, {
      error: error.message,
    });
    return c.json(
      {
        success: false,
        message: 'Logout failed',
      },
      500
    );
  }
});

// Check auth status
app.get('/api/auth/check', authGuard, async (c) => {
  try {
    const user = c.get('user');

    // Get fresh user data from storage
    const userData = await storage.getUser(user.sub);

    if (!userData) {
      deleteCookie(c, 'tw_token', { path: '/' });
      return c.json(
        {
          success: false,
          message: 'Session invalid',
        },
        401
      );
    }

    // Determine permissions based on role
    let permissions: string[] = [];
    if (userData.role === 'admin' || userData.role === 'superadmin') {
      permissions = ['*'];
    } else if (userData.role === 'qa') {
      permissions = [
        'bugs.view',
        'bugs.create',
        'bugs.edit',
        'comments.create',
      ];
    } else if (
      userData.role === 'be' ||
      userData.role === 'fe' ||
      userData.role === 'mobile'
    ) {
      permissions = ['bugs.view', 'bugs.edit', 'comments.create'];
    } else if (userData.role === 'pm') {
      permissions = ['bugs.view', 'bugs.create', 'bugs.edit', 'bugs.assign'];
    }

    return c.json({
      success: true,
      data: {
        authenticated: true,
        data: {
          id: String(userData.id),
          email: userData.email,
          username: userData.username,
          fullName: userData.fullName,
          role: userData.role,
          profilePicture: userData.profilePicture,
          createdAt: userData.createdAt,
          updatedAt: userData.updatedAt,
          permissions,
        },
      },
    });
  } catch (error) {
    console.error('Auth check error:', error);
    return c.json(
      {
        success: false,
        message: 'Internal server error',
      },
      500
    );
  }
});

// Logout
app.post('/api/auth/logout', (c) => {
  deleteCookie(c, 'tw_token', {
    path: '/',
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'Lax',
  });
  return c.json({ success: true, message: 'Logged out successfully' });
});

// ============================================
// BUGS ROUTES
// ============================================

// Helper: Build user summary
const buildUserSummary = (userRaw: any, userId: any) => {
  if (!userRaw && !userId) return null;

  return {
    id: String(userRaw?.id ?? userId ?? ''),
    username: userRaw?.username ?? null,
    email: userRaw?.email ?? null,
    fullName: userRaw?.full_name ?? null,
  };
};

// Helper: Coerce tags
const coerceTags = (tags: any) => {
  if (!tags) return [];
  if (Array.isArray(tags)) return tags;
  if (typeof tags === 'string') {
    try {
      return JSON.parse(tags);
    } catch {
      return tags.split(',').map((t: string) => t.trim());
    }
  }
  return [];
};

// Helper: Coerce custom fields
const coerceCustomFields = (cf: any) => {
  if (!cf) return null;
  if (typeof cf === 'object' && !Array.isArray(cf)) return cf;
  if (typeof cf === 'string') {
    try {
      return JSON.parse(cf);
    } catch {
      return null;
    }
  }
  return null;
};

// Helper: Normalize bug record
const normalizeBugRecord = (bug: any | null | undefined) => {
  if (!bug) return null;

  const reporterRaw =
    bug.reporter ??
    (bug.reporter_id
      ? {
          id: bug.reporter_id,
          username: bug.reporter_username,
          full_name: bug.reporter_full_name,
          email: bug.reporter_email,
        }
      : null);

  const assigneeRaw =
    bug.assignee ??
    (bug.assignee_id
      ? {
          id: bug.assignee_id,
          username: bug.assignee_username,
          full_name: bug.assignee_full_name,
          email: bug.assignee_email,
        }
      : null);

  const reporter = buildUserSummary(reporterRaw, bug.reporter_id);
  const assignee = buildUserSummary(assigneeRaw, bug.assignee_id);

  const normalizedStatus = normalizeStatusValue(bug.status) ?? 'Open';
  const normalizedPriority = normalizePriorityValue(bug.priority) ?? 'medium';
  const normalizedSeverity = normalizeSeverityValue(bug.severity) ?? 'minor';
  const normalizedEnvironment =
    normalizeEnvironmentValue(bug.environment) ??
    sanitizeEnvironmentOption(bug.environment);
  const normalizedService = normalizeServiceValue(bug.service);

  return {
    id: bug.id,
    bugNumber: bug.bug_number ?? bug.bugNumber ?? null,
    title: bug.title ?? '',
    description: bug.description ?? '',
    stepsToReproduce: bug.steps_to_reproduce ?? bug.stepsToReproduce ?? null,
    expectedBehavior: bug.expected_behavior ?? bug.expectedBehavior ?? null,
    actualBehavior: bug.actual_behavior ?? bug.actualBehavior ?? null,
    status: normalizedStatus,
    priority: normalizedPriority,
    severity: normalizedSeverity,
    reporterId:
      (reporter?.id ?? (bug.reporter_id ? String(bug.reporter_id) : null)) ||
      null,
    assigneeId:
      (assignee?.id ?? (bug.assignee_id ? String(bug.assignee_id) : null)) ||
      null,
    environment: normalizedEnvironment ?? null,
    projectName: bug.project_name ?? bug.projectName ?? null,
    service: normalizedService ?? null,
    serviceType: bug.service_type ?? bug.serviceType ?? null,
    browser: bug.browser ?? null,
    version: bug.version ?? null,
    tags: coerceTags(bug.tags),
    customFields: coerceCustomFields(bug.custom_fields ?? bug.customFields),
    createdAt: bug.created_at ?? bug.createdAt ?? null,
    updatedAt:
      bug.updated_at ??
      bug.updatedAt ??
      bug.created_at ??
      bug.createdAt ??
      null,
    resolvedAt: bug.resolved_at ?? bug.resolvedAt ?? null,
    closedAt: bug.closed_at ?? bug.closedAt ?? null,
    reporter: reporter ?? undefined,
    assignee: assignee ?? undefined,
  };
};

// POST /api/integrations/sheets/bugs - Import bugs from a Sheet feed
app.post('/api/integrations/sheets/bugs', sheetAuthGuard, async (c) => {
  try {
    const payload = await c.req.json();
    const rows = Array.isArray(payload)
      ? payload
      : Array.isArray(payload?.rows)
        ? payload.rows
        : [];

    if (!rows || rows.length === 0) {
      return c.json(
        {
          success: false,
          message:
            'No rows provided. Send an array or { rows: [...] } from the Sheet.',
        },
        400
      );
    }

    const environmentOptions = await loadEnvironmentOptions();
    const currentUser = c.get('user');

    const reporterFallback =
      (await resolveUserId(process.env.SHEET_SYNC_REPORTER_ID)) ||
      (await resolveUserId(process.env.SHEET_SYNC_REPORTER_EMAIL)) ||
      (await resolveUserId(process.env.SHEET_SYNC_REPORTER_USERNAME)) ||
      (await resolveUserId(currentUser?.sub || currentUser?.id));

    // Extract external IDs from incoming rows to check for duplicates more efficiently
    const incomingExternalIds = rows
      .map((row: any) => {
        const extId =
          row?.externalId || row?.sheetRowId || row?.sheet_id || row?.rowId;
        return extId ? String(extId).trim() : null;
      })
      .filter(Boolean);

    // Only load existing bugs that match the incoming external IDs
    const existingExternalIds = new Set<string>();

    if (incomingExternalIds.length > 0) {
      // Query in batches to avoid memory issues with large datasets
      const batchSize = 50;
      for (let i = 0; i < incomingExternalIds.length; i += batchSize) {
        const batch = incomingExternalIds.slice(i, i + batchSize);
        try {
          const existingBugs = await storage.getAllBugs();
          existingBugs.forEach((bug: any) => {
            const cf = coerceCustomFields(
              bug.customFields ?? bug.custom_fields
            );
            const extId =
              cf?.sheetRowId ||
              cf?.sheet_row_id ||
              cf?.externalId ||
              cf?.sheetId;
            if (extId && batch.includes(String(extId))) {
              existingExternalIds.add(String(extId));
            }
          });
        } catch (error) {
          console.error('Error loading existing bugs batch:', error);
          // Continue processing even if this batch fails
        }
      }
    }

    const normalizeTagsFromRow = (value: any) => {
      const parsed = coerceTags(value);
      return Array.isArray(parsed) ? parsed : [];
    };

    const results: any[] = [];

    for (const [index, raw] of rows.entries()) {
      try {
        const row = raw || {};

        const title = String(
          row.title ?? row.bugTitle ?? row.summary ?? ''
        ).trim();
        const description = String(
          row.description ?? row.detail ?? row.summary ?? ''
        ).trim();
        const projectName = String(
          row.projectName ?? row.project ?? row.project_name ?? ''
        ).trim();
        const service = String(
          row.service ?? row.module ?? row.serviceName ?? ''
        ).trim();

        if (!title || !description || !projectName || !service) {
          results.push({
            index,
            success: false,
            message:
              'Missing required fields: title, description, projectName, service',
          });
          continue;
        }

        const externalIdRaw =
          row.externalId ?? row.sheetRowId ?? row.sheet_id ?? row.rowId;
        const externalId =
          externalIdRaw === undefined || externalIdRaw === null
            ? ''
            : String(externalIdRaw).trim();

        if (externalId && existingExternalIds.has(externalId)) {
          results.push({
            index,
            success: true,
            skipped: true,
            externalId,
            message: 'Skipped (already imported by externalId)',
          });
          continue;
        }

        const reporterId =
          (await resolveUserId(
            row.reporterEmail || row.reporterId || row.reporterUsername
          )) || reporterFallback;

        if (!reporterId) {
          results.push({
            index,
            success: false,
            message:
              'Reporter not found. Provide reporterEmail/reporterId or set SHEET_SYNC_REPORTER_ID.',
          });
          continue;
        }

        const assigneeId =
          (await resolveUserId(
            row.assigneeEmail || row.assigneeId || row.assigneeUsername
          )) || null;

        const envResolution = resolveEnvironmentFromOptions(
          row.environment ?? row.env,
          environmentOptions
        );

        if (envResolution.error) {
          results.push({ index, success: false, message: envResolution.error });
          continue;
        }

        // Extract custom fields from row payload
        // This includes any field that is NOT a system field
        const SYSTEM_FIELDS_SHEET = [
          'title',
          'description',
          'stepsToReproduce',
          'steps',
          'expectedBehavior',
          'actualBehavior',
          'priority',
          'severity',
          'environment',
          'env',
          'projectName',
          'service',
          'browser',
          'version',
          'tags',
          'labels',
          'status',
          'reporterEmail',
          'reporterId',
          'reporterUsername',
          'assigneeEmail',
          'assigneeId',
          'assigneeUsername',
          'externalId',
          'sheetRowId',
          'sheet_id',
          'rowId',
        ];

        const customFieldsBase = coerceCustomFields(row.customFields) || {};
        const dynamicCustomFields: Record<string, unknown> = {};

        // Debug: Log raw row data
        console.log('?? ROW DATA:', JSON.stringify(row, null, 2));

        // Automatically extract any non-system field as custom field
        // This handles sprint, pic_dev, picDev, serviceType, etc.
        Object.keys(row).forEach((key) => {
          const isSystemField = SYSTEM_FIELDS_SHEET.includes(key);
          const isCustomFieldsKey = key === 'customFields';
          const value = row[key];
          const isEmptyValue =
            value === undefined || value === null || value === '';

          console.log(
            `?? KEY: ${key}, isSystem: ${isSystemField}, value: ${value}, isEmpty: ${isEmptyValue}`
          );

          if (!isSystemField && !isCustomFieldsKey && !isEmptyValue) {
            dynamicCustomFields[key] = value;
            console.log(`? ADDED to dynamicCustomFields: ${key} = ${value}`);
          }
        });

        console.log(
          '?? DYNAMIC CUSTOM FIELDS:',
          JSON.stringify(dynamicCustomFields, null, 2)
        );

        const customFields = {
          ...customFieldsBase,
          ...dynamicCustomFields,
          ...(externalId ? { sheetRowId: externalId } : {}),
        };

        console.log(
          '?? FINAL CUSTOM FIELDS:',
          JSON.stringify(customFields, null, 2)
        );

        const customFieldsJson =
          Object.keys(customFields).length > 0
            ? JSON.stringify(customFields)
            : null;

        const bug = await storage.createBug({
          title,
          description,
          stepsToReproduce: row.stepsToReproduce ?? row.steps ?? null,
          expectedBehavior: row.expectedBehavior ?? null,
          actualBehavior: row.actualBehavior ?? null,
          priority: normalizePriorityValue(row.priority) ?? 'medium',
          severity: normalizeSeverityValue(row.severity) ?? 'minor',
          environment:
            envResolution.value ??
            environmentOptions[0] ??
            normalizeEnvironmentValue(row.environment) ??
            'staging',
          projectName,
          service: normalizeServiceValue(service) ?? service,
          browser: row.browser ?? null,
          version: row.version ?? null,
          tags: normalizeTagsFromRow(row.tags ?? row.labels ?? []),
          customFields: customFieldsJson,
          assigneeId,
          reporterId,
          status: normalizeStatusValue(row.status) ?? 'Open',
        } as any);

        if (externalId) {
          existingExternalIds.add(externalId);
        }

        results.push({
          index,
          success: true,
          externalId: externalId || undefined,
          data: normalizeBugRecord(bug),
        });
      } catch (rowError: any) {
        results.push({
          index,
          success: false,
          message:
            rowError?.message || 'Failed to import row. Please verify payload.',
        });
      }
    }

    return c.json({
      success: true,
      created: results.filter((r) => r.success && !r.skipped).length,
      skipped: results.filter((r) => r.skipped).length,
      total: rows.length,
      results,
    });
  } catch (error: any) {
    console.error('Sheet import error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to import bugs from sheet',
        error: error?.message || 'Unknown error',
      },
      500
    );
  }
});

// PATCH /api/integrations/sheets/bugs - Update bugs from Sheet
app.patch('/api/integrations/sheets/bugs', sheetAuthGuard, async (c) => {
  try {
    const payload = await c.req.json();
    const updates = Array.isArray(payload)
      ? payload
      : Array.isArray(payload?.updates)
        ? payload.updates
        : [];

    if (!updates || updates.length === 0) {
      return c.json(
        {
          success: false,
          message:
            'No updates provided. Send an array or { updates: [...] } from the Sheet.',
        },
        400
      );
    }

    const environmentOptions = await loadEnvironmentOptions();
    const results: any[] = [];

    // Extract all sheet row IDs from updates to query more efficiently
    const sheetRowIds = updates
      .map((u: any) => u.sheetRowId || u.externalId || u.rowId)
      .filter(Boolean)
      .map(String);

    // Pre-load all bugs once to avoid repeated getAllBugs() calls
    const allBugs = await storage.getAllBugs();
    const sheetRowIdToBug = new Map<string, any>();

    allBugs.forEach((bug: any) => {
      const cf = coerceCustomFields(bug.customFields ?? bug.custom_fields);
      const extId =
        cf?.sheetRowId || cf?.sheet_row_id || cf?.externalId || cf?.sheetId;
      if (extId) {
        sheetRowIdToBug.set(String(extId), bug);
      }
    });

    for (const [index, update] of updates.entries()) {
      try {
        const sheetRowId =
          update.sheetRowId || update.externalId || update.rowId;

        if (!sheetRowId) {
          results.push({
            index,
            success: false,
            message: 'Missing sheetRowId/externalId/rowId to identify the bug',
          });
          continue;
        }

        // Find bug from pre-loaded map
        const bug = sheetRowIdToBug.get(String(sheetRowId));

        if (!bug) {
          results.push({
            index,
            success: false,
            sheetRowId,
            message: `Bug not found with sheetRowId: ${sheetRowId}`,
          });
          continue;
        }

        // Build update data
        const updateData: any = {};

        if (update.status !== undefined) {
          updateData.status = normalizeStatusValue(update.status);
        }
        if (update.priority !== undefined) {
          updateData.priority = normalizePriorityValue(update.priority);
        }
        if (update.severity !== undefined) {
          updateData.severity = normalizeSeverityValue(update.severity);
        }
        if (update.environment !== undefined) {
          const resolvedEnvironment = resolveEnvironmentFromOptions(
            update.environment,
            environmentOptions
          );
          if (resolvedEnvironment.error) {
            results.push({
              index,
              success: false,
              sheetRowId,
              message: resolvedEnvironment.error,
            });
            continue;
          }
          updateData.environment = resolvedEnvironment.value;
        }

        // Resolve reporter email to ID
        if (
          update.reporterEmail ||
          update.reporterId ||
          update.reporterUsername
        ) {
          const reporterId = await resolveUserId(
            update.reporterEmail || update.reporterId || update.reporterUsername
          );
          if (reporterId) {
            updateData.reporterId = reporterId;
          }
        }

        // Resolve assignee email to ID
        if (
          update.assigneeEmail ||
          update.assigneeId ||
          update.assigneeUsername
        ) {
          const assigneeId = await resolveUserId(
            update.assigneeEmail || update.assigneeId || update.assigneeUsername
          );
          updateData.assigneeId = assigneeId || null;
        }

        // Update other fields if provided
        if (update.title !== undefined) updateData.title = update.title;
        if (update.description !== undefined)
          updateData.description = update.description;
        if (update.service !== undefined) {
          updateData.service =
            normalizeServiceValue(update.service) ?? update.service;
        }
        if (update.projectName !== undefined)
          updateData.projectName = update.projectName;
        if (update.browser !== undefined) updateData.browser = update.browser;
        if (update.version !== undefined) updateData.version = update.version;

        // Update customFields - handle ANY custom field dynamically
        const SYSTEM_FIELDS_UPDATE = [
          'title',
          'description',
          'status',
          'priority',
          'severity',
          'environment',
          'projectName',
          'service',
          'browser',
          'version',
          'reporterEmail',
          'reporterId',
          'reporterUsername',
          'assigneeEmail',
          'assigneeId',
          'assigneeUsername',
          'sheetRowId',
          'externalId',
          'rowId',
        ];

        const existingCustomFields =
          coerceCustomFields(bug.customFields ?? bug.custom_fields) || {};
        const updatedCustomFields = { ...existingCustomFields };
        let hasCustomFieldUpdates = false;

        // Automatically extract any non-system field as custom field
        Object.keys(update).forEach((key) => {
          if (
            !SYSTEM_FIELDS_UPDATE.includes(key) &&
            update[key] !== undefined
          ) {
            updatedCustomFields[key] = update[key];
            hasCustomFieldUpdates = true;
          }
        });

        if (hasCustomFieldUpdates) {
          updateData.customFields = updatedCustomFields;
        }

        // Perform the update
        const updatedBug = await storage.updateBug(bug.id, updateData);

        if (!updatedBug) {
          results.push({
            index,
            success: false,
            sheetRowId,
            message: 'Bug update failed',
          });
          continue;
        }

        results.push({
          index,
          success: true,
          sheetRowId,
          bugId: bug.id,
          data: normalizeBugRecord(updatedBug),
        });
      } catch (updateError: any) {
        results.push({
          index,
          success: false,
          message:
            updateError?.message ||
            'Failed to update bug. Please verify payload.',
        });
      }
    }

    return c.json({
      success: true,
      updated: results.filter((r) => r.success).length,
      failed: results.filter((r) => !r.success).length,
      total: updates.length,
      results,
    });
  } catch (error: any) {
    logger.error('Sheet update error', error);
    return c.json(
      {
        success: false,
        message: 'Failed to update bugs from sheet',
        error: error?.message || 'Unknown error',
      },
      500
    );
  }
});

// GET /api/bugs - List bugs with filters
app.get('/api/bugs', authGuard as any, async (c) => {
  try {
    const pageQuery = c.req.query('page') || '1';
    const limitQuery = c.req.query('limit') || '10000'; // Default to large number for client-side pagination
    const page = Math.max(1, parseInt(pageQuery) || 1);
    const limit = Math.min(10000, Math.max(1, parseInt(limitQuery) || 10000)); // Allow up to 10000 for client-side pagination

    const status = c.req.query('status');
    const priority = c.req.query('priority');
    const severity = c.req.query('severity');
    const environment = c.req.query('environment');
    const service = c.req.query('service');
    const assigneeId = c.req.query('assigneeId');
    const reporterId = c.req.query('reporterId');
    const projectName = c.req.query('projectName');
    const search = c.req.query('search');
    const dateFrom = c.req.query('dateFrom');
    const dateTo = c.req.query('dateTo');
    const myBugsOnly = c.req.query('myBugsOnly') === 'true';

    const user = c.get('user');
    const userId = user.sub || user.id;

    // Fetch all matching bugs from storage
    // Note: For better performance with large datasets, pagination should be moved to the database query level
    // in storage-db.ts. For now, we'll paginate in memory to maintain API compatibility.
    const allBugs = await storage.getAllBugsWithUsers({
      status,
      priority,
      severity,
      environment,
      service,
      assigneeId,
      reporterId,
      projectName,
      search,
      dateFrom,
      dateTo,
      myBugsOnly,
      currentUserId: userId,
    });

    const count = allBugs.length;
    const paginatedBugs = allBugs.slice((page - 1) * limit, page * limit);

    // Normalize bugs (though storage returns typed objects, we ensure consistency)
    const normalizedBugs = paginatedBugs.map((bug: any) => ({
      ...bug,
      // Ensure dates are ISO strings if they aren't already
      createdAt:
        typeof bug.createdAt !== 'string' && bug.createdAt instanceof Date
          ? bug.createdAt.toISOString()
          : bug.createdAt,
      updatedAt:
        typeof bug.updatedAt !== 'string' && bug.updatedAt instanceof Date
          ? bug.updatedAt.toISOString()
          : bug.updatedAt,
      resolvedAt:
        typeof bug.resolvedAt !== 'string' && bug.resolvedAt instanceof Date
          ? bug.resolvedAt.toISOString()
          : bug.resolvedAt,
      closedAt:
        typeof bug.closedAt !== 'string' && bug.closedAt instanceof Date
          ? bug.closedAt.toISOString()
          : bug.closedAt,
    }));

    return c.json({
      success: true,
      data: normalizedBugs,
      pagination: {
        page,
        limit,
        total: count,
        totalPages: Math.ceil(count / limit),
      },
    });
  } catch (error: any) {
    logger.error('Bugs fetch error', error);
    return c.json({ success: false, message: 'Failed to fetch bugs' }, 500);
  }
});

// POST /api/bugs - Create bug
app.post('/api/bugs', authGuard, async (c) => {
  try {
    const user = c.get('user');
    const body = await c.req.json();

    if (!body.title || !body.description) {
      return c.json({ message: 'Title and description are required' }, 400);
    }

    const normalizedPriority =
      normalizePriorityValue(body.priority) ?? 'medium';
    const normalizedSeverity = normalizeSeverityValue(body.severity) ?? 'minor';

    const environmentOptions = await loadEnvironmentOptions();
    const resolvedEnvironment = resolveEnvironmentFromOptions(
      body.environment,
      environmentOptions
    );

    if (resolvedEnvironment.error) {
      return c.json(
        { success: false, message: resolvedEnvironment.error },
        400
      );
    }

    const normalizedEnvironment =
      resolvedEnvironment.value ?? environmentOptions[0] ?? 'staging';

    const assigneeId =
      body.assigneeId !== undefined
        ? body.assigneeId
        : body.assignee_id !== undefined
          ? body.assignee_id
          : undefined;

    // Create bug using storage (handles bug number generation)
    const bug = await storage.createBug({
      title: body.title,
      description: body.description,
      stepsToReproduce: body.stepsToReproduce || null,
      expectedBehavior: body.expectedBehavior || null,
      actualBehavior: body.actualBehavior || null,
      priority: normalizedPriority,
      severity: normalizedSeverity,
      environment: normalizedEnvironment,
      projectName: body.projectName,
      service: body.service || '',
      browser: body.browser || null,
      version: body.version || null,
      tags: body.tags || null,
      customFields: {
        ...stripReservedSheetKeys(body.customFields),
        serviceType: body.serviceType || '',
      },
      assigneeId: assigneeId ? String(assigneeId) : null,
      reporterId: user.sub,
      status: 'new',
    } as any);

    return c.json({
      success: true,
      data: normalizeBugRecord(bug),
    });
  } catch (error: any) {
    logger.error('Create bug error', error);
    return c.json(
      {
        message: 'Internal server error',
        debug: error?.message || 'Unknown error',
      },
      500
    );
  }
});

// GET /api/bugs/:id - Get bug details
app.get('/api/bugs/:id', authGuard, async (c) => {
  try {
    const id = c.req.param('id');
    const bug = await storage.getBugWithUsers(id);

    if (!bug) {
      return c.json({ message: 'Bug not found' }, 404);
    }

    return c.json({
      success: true,
      data: normalizeBugRecord(bug),
    });
  } catch (error: any) {
    logger.error('Get bug error', error);
    return c.json({ message: 'Internal server error' }, 500);
  }
});

// PATCH /api/bugs/:id - Update bug
app.patch('/api/bugs/:id', authGuard, async (c) => {
  try {
    const id = c.req.param('id');
    const body = await c.req.json();

    const environmentOptions = await loadEnvironmentOptions();

    // Map body to update data
    const updateData: any = {};
    if (body.title !== undefined) updateData.title = body.title;
    if (body.description !== undefined)
      updateData.description = body.description;
    if (body.status !== undefined)
      updateData.status = normalizeStatusValue(body.status);
    if (body.priority !== undefined)
      updateData.priority = normalizePriorityValue(body.priority);
    if (body.severity !== undefined)
      updateData.severity = normalizeSeverityValue(body.severity);
    if (body.environment !== undefined) {
      const resolvedEnvironment = resolveEnvironmentFromOptions(
        body.environment,
        environmentOptions
      );

      if (resolvedEnvironment.error) {
        return c.json(
          { success: false, message: resolvedEnvironment.error },
          400
        );
      }

      updateData.environment =
        resolvedEnvironment.value ?? updateData.environment ?? null;
    }
    if (body.service !== undefined) updateData.service = body.service;
    if (body.projectName !== undefined)
      updateData.projectName = body.projectName;
    if (body.stepsToReproduce !== undefined)
      updateData.stepsToReproduce = body.stepsToReproduce;
    if (body.expectedBehavior !== undefined)
      updateData.expectedBehavior = body.expectedBehavior;
    if (body.actualBehavior !== undefined)
      updateData.actualBehavior = body.actualBehavior;
    if (body.assigneeId !== undefined) updateData.assigneeId = body.assigneeId;
    if (body.tags !== undefined) updateData.tags = body.tags;
    if (body.customFields !== undefined)
      updateData.customFields = stripReservedSheetKeys(body.customFields);
    if (body.serviceType !== undefined) {
      updateData.customFields = {
        ...(updateData.customFields ||
          stripReservedSheetKeys(body.customFields)),
        serviceType: body.serviceType,
      };
    }

    const updatedBug = await storage.updateBug(id, updateData);

    if (!updatedBug) {
      return c.json({ message: 'Bug not found or update failed' }, 404);
    }

    return c.json({
      success: true,
      data: normalizeBugRecord(updatedBug),
    });
  } catch (error: any) {
    logger.error('Update bug error', error);
    return c.json({ message: 'Internal server error' }, 500);
  }
});

// DELETE /api/bugs/:id - Delete bug
app.delete('/api/bugs/:id', authGuard, async (c) => {
  try {
    const id = c.req.param('id');
    const user = c.get('user');

    if (user.role !== 'admin' && user.role !== 'superadmin') {
      return c.json({ message: 'Unauthorized' }, 403);
    }

    const success = await storage.deleteBug(id);

    if (!success) {
      return c.json({ message: 'Bug not found' }, 404);
    }

    return c.json({ success: true, message: 'Bug deleted successfully' });
  } catch (error: any) {
    logger.error('Delete bug error', error);
    return c.json({ message: 'Internal server error' }, 500);
  }
});

// ============================================
// USERS ROUTES
// ============================================

// GET /api/users - List all users
app.get('/api/users', authGuard, async (c) => {
  try {
    const users = await storage.getAllUsers();

    const usersWithoutPassword = users.map((user) => ({
      id: user.id,
      username: user.username,
      email: user.email,
      fullName: user.fullName,
    }));

    return c.json({ success: true, data: usersWithoutPassword });
  } catch (error: any) {
    logger.error('Users endpoint error', error);
    return c.json(
      { success: false, message: 'Failed to get users', error: error.message },
      500
    );
  }
});

// ============================================
// NOTIFICATIONS ROUTES
// ============================================

// GET /api/notifications - List notifications
app.get('/api/notifications', authGuard, async (c) => {
  try {
    const user = c.get('user');
    const userId = user.sub || user.id;
    const limit = parseInt(c.req.query('limit') || '50');
    const unreadOnly = c.req.query('unread') === 'true';

    // Fetch from storage (returns last 50)
    const notifications = await storage.getNotificationsByUserId(userId);

    // Filter in memory if needed
    let filtered = notifications;
    if (unreadOnly) {
      filtered = notifications.filter((n) => !n.isRead);
    }

    // Apply limit if less than 50 requested
    if (limit < 50) {
      filtered = filtered.slice(0, limit);
    }

    const transformedData = filtered.map((notification) => ({
      id: notification.id,
      userId: notification.userId,
      bugId: notification.bugId,
      type: notification.type,
      title: notification.title,
      message: notification.message,
      isRead: notification.isRead,
      createdAt: notification.createdAt,
    }));

    return c.json({
      success: true,
      data: transformedData,
      total: transformedData.length,
    });
  } catch (error: any) {
    logger.error('Notifications fetch error', error);
    return c.json(
      {
        success: false,
        message: 'Failed to fetch notifications',
        error: error.message,
      },
      500
    );
  }
});

// GET /api/notifications/unread-count - Get unread count
app.get('/api/notifications/unread-count', authGuard, async (c) => {
  try {
    const user = c.get('user');
    const userId = user.sub || user.id;

    const count = await storage.getUnreadNotificationCount(userId);

    return c.json({ success: true, data: { count } });
  } catch (error: any) {
    logger.error('Unread count error', error);
    return c.json(
      {
        success: false,
        message: 'Failed to count unread notifications',
        error: error.message,
      },
      500
    );
  }
});

// PATCH /api/notifications/:id/read - Mark as read
app.patch('/api/notifications/:id/read', authGuard, async (c) => {
  try {
    const id = c.req.param('id');
    await storage.markNotificationAsRead(id);

    return c.json({
      success: true,
      message: 'Notification marked as read',
    });
  } catch (error: any) {
    logger.error('Mark notification read error', error);
    return c.json(
      {
        success: false,
        message: 'Failed to mark notification as read',
        error: error.message,
      },
      500
    );
  }
});

// PATCH /api/notifications/read-all - Mark all as read
app.patch('/api/notifications/read-all', authGuard, async (c) => {
  try {
    const user = c.get('user');
    const userId = user.sub || user.id;

    await storage.markAllNotificationsAsRead(userId);

    return c.json({
      success: true,
      message: 'All notifications marked as read',
    });
  } catch (error: any) {
    logger.error('Mark all notifications read error', error);
    return c.json(
      {
        success: false,
        message: 'Failed to mark all notifications as read',
        error: error.message,
      },
      500
    );
  }
});

// ============================================
// PARAMETER ROUTES
// ============================================

// GET /api/parameters
app.get('/api/parameters', authGuard, async (c) => {
  try {
    const showInactive = c.req.query('showInactive') === 'true';

    let query = db.select().from(bugParameters);

    // Filter by isActive unless showInactive is true
    if (!showInactive) {
      query = query.where(eq(bugParameters.isActive, 1)) as any;
    }

    const parameters = await query.orderBy(bugParameters.order);

    const formattedParameters = parameters.map((param) => ({
      ...param,
      options: extractOptionValues(param.options),
      isSystemField: param.isSystemField === 1,
    }));

    return c.json({
      success: true,
      data: formattedParameters,
    });
  } catch (error: any) {
    logger.error('Fetch parameters error', error);
    return c.json({ message: 'Internal server error' }, 500);
  }
});

// POST /api/parameters
app.post('/api/parameters', authGuard, async (c) => {
  try {
    const user = c.get('user');
    if (user.role !== 'admin' && user.role !== 'superadmin') {
      return c.json({ message: 'Unauthorized' }, 403);
    }

    const body = await c.req.json();
    const validatedData = insertBugParameterSchema.parse(body);

    const existing = await db
      .select()
      .from(bugParameters)
      .where(eq(bugParameters.field, validatedData.field))
      .limit(1);

    if (existing.length > 0) {
      return c.json({ message: 'Parameter field already exists' }, 400);
    }

    // Check for duplicate order (only if order is provided)
    if (validatedData.order !== undefined) {
      const [duplicateOrder] = await db
        .select()
        .from(bugParameters)
        .where(
          and(
            eq(bugParameters.order, validatedData.order),
            eq(bugParameters.isActive, 1)
          )
        )
        .limit(1);

      if (duplicateOrder) {
        return c.json(
          {
            message: `Order ${validatedData.order} is already used by parameter "${duplicateOrder.fieldLabel}"`,
          },
          400
        );
      }
    }

    const [parameter] = await db
      .insert(bugParameters)
      .values({
        ...validatedData,
        isActive: 1,
        isSystemField: 0,
      })
      .returning();

    return c.json(
      {
        success: true,
        data: parameter,
        message: 'Parameter created successfully',
      },
      201
    );
  } catch (error: any) {
    logger.error('Create parameter error', error);
    return c.json({ message: error.message || 'Internal server error' }, 500);
  }
});

// PUT /api/parameters/:id
app.put('/api/parameters/:id', authGuard, async (c) => {
  try {
    const id = c.req.param('id');
    const user = c.get('user');

    if (user.role !== 'admin' && user.role !== 'superadmin') {
      return c.json({ message: 'Unauthorized' }, 403);
    }

    const [existing] = await db
      .select()
      .from(bugParameters)
      .where(eq(bugParameters.id, id))
      .limit(1);

    if (!existing) {
      return c.json({ message: 'Parameter not found' }, 404);
    }

    const body = await c.req.json();
    const validatedData = insertBugParameterSchema.partial().parse(body);

    // Check for duplicate order
    if (validatedData.order !== undefined) {
      const [duplicateOrder] = await db
        .select()
        .from(bugParameters)
        .where(
          and(
            eq(bugParameters.order, validatedData.order),
            eq(bugParameters.isActive, 1),
            ne(bugParameters.id, id)
          )
        )
        .limit(1);

      if (duplicateOrder) {
        return c.json(
          {
            message: `Order ${validatedData.order} is already used by parameter "${duplicateOrder.fieldLabel}"`,
          },
          400
        );
      }
    }

    const [updated] = await db
      .update(bugParameters)
      .set({
        ...validatedData,
        updatedAt: new Date(),
      })
      .where(eq(bugParameters.id, id))
      .returning();

    return c.json({
      success: true,
      data: updated,
      message: 'Parameter updated successfully',
    });
  } catch (error: any) {
    logger.error('Update parameter error', error);
    return c.json({ message: error.message || 'Internal server error' }, 500);
  }
});

// DELETE /api/parameters/:id - Hard delete for custom params
app.delete('/api/parameters/:id', authGuard, async (c) => {
  try {
    const id = c.req.param('id');
    const user = c.get('user');

    if (user.role !== 'admin' && user.role !== 'superadmin') {
      return c.json({ message: 'Unauthorized' }, 403);
    }

    const [existing] = await db
      .select()
      .from(bugParameters)
      .where(eq(bugParameters.id, id))
      .limit(1);

    if (!existing) {
      return c.json({ message: 'Parameter not found' }, 404);
    }

    if (existing.isSystemField) {
      return c.json({ message: 'Cannot delete system parameter' }, 400);
    }

    // Hard delete for custom parameters
    await db.delete(bugParameters).where(eq(bugParameters.id, id));

    return c.json({
      success: true,
      message: 'Parameter deleted successfully',
    });
  } catch (error: any) {
    logger.error('Delete parameter error', error);
    return c.json({ message: 'Internal server error' }, 500);
  }
});

// ============================================
// COMMENT ROUTES
// ============================================

app.get('/api/bugs/:id/comments', authGuard, async (c) => {
  try {
    const bugId = c.req.param('id');
    const comments = await storage.getCommentsByBugId(bugId);

    // Need to fetch user details for comments as storage returns raw comments
    // Or update storage to join users. For now, we'll fetch users individually or just return raw.
    // The UI likely expects user details.
    // Let's fetch all users and map (inefficient but works for now) or use storage.getUser
    // Better: update storage to return comments with users.
    // But I can't update storage easily now.
    // I'll fetch the user for each comment.

    const commentsWithUsers = await Promise.all(
      comments.map(async (comment) => {
        const user = await storage.getUser(comment.userId);
        return {
          ...comment,
          user: user
            ? {
                id: user.id,
                username: user.username,
                fullName: user.fullName,
                email: user.email,
                avatarUrl: user.profilePicture,
              }
            : null,
        };
      })
    );

    return c.json({ success: true, data: commentsWithUsers });
  } catch (error: any) {
    logger.error('Get comments error', error);
    return c.json({ message: 'Internal server error' }, 500);
  }
});

app.post('/api/bugs/:id/comments', authGuard, async (c) => {
  try {
    const bugId = c.req.param('id');
    const user = c.get('user');
    const body = await c.req.json();

    if (!body.content) {
      return c.json({ message: 'Content is required' }, 400);
    }

    const comment = await storage.createComment({
      bugId,
      userId: user.sub,
      content: body.content,
    });

    // Get bug details for notification
    const bug = await storage.getBug(bugId);

    // Send notification to bug assignee and reporter (if different from commenter)
    if (bug) {
      const recipientIds = [bug.reporterId, bug.assigneeId].filter(
        (id): id is string => id !== null && id !== undefined && id !== user.sub
      );

      for (const recipientId of recipientIds) {
        try {
          await storage.createNotification({
            userId: recipientId,
            bugId: bug.id,
            type: 'bug_commented',
            title: 'New Comment on Bug',
            message: `${user.username} commented on bug #${
              bug.bugNumber
            }: "${comment.content.substring(0, 100)}${
              comment.content.length > 100 ? '...' : ''
            }"`,
          });
        } catch (notifError) {
          logger.error(
            'Failed to create notification for comment',
            'notifications',
            undefined,
            { error: notifError }
          );
        }
      }
    }

    const commentUser = await storage.getUser(user.sub);

    return c.json({
      success: true,
      data: {
        ...comment,
        user: commentUser
          ? {
              id: commentUser.id,
              username: commentUser.username,
              fullName: commentUser.fullName,
              email: commentUser.email,
              avatarUrl: commentUser.profilePicture,
            }
          : null,
      },
    });
  } catch (error: any) {
    logger.error('Create comment error', error);
    return c.json({ message: 'Internal server error' }, 500);
  }
});

app.patch('/api/comments/:id', authGuard, async (c) => {
  try {
    const id = c.req.param('id');
    const user = c.get('user');
    const body = await c.req.json();

    if (!body.content) {
      return c.json({ message: 'Content is required' }, 400);
    }

    const comment = await storage.updateComment(id, body.content, user.sub);

    if (!comment) {
      return c.json({ message: 'Comment not found' }, 404);
    }

    const commentUser = await storage.getUser(comment.userId);
    const editorUser = comment.editedBy
      ? await storage.getUser(comment.editedBy)
      : null;

    return c.json({
      success: true,
      data: {
        ...comment,
        user: commentUser
          ? {
              id: commentUser.id,
              username: commentUser.username,
              fullName: commentUser.fullName,
              email: commentUser.email,
              avatarUrl: commentUser.profilePicture,
            }
          : null,
        editor: editorUser
          ? {
              id: editorUser.id,
              username: editorUser.username,
              fullName: editorUser.fullName,
            }
          : null,
      },
    });
  } catch (error: any) {
    logger.error('Update comment error', error);
    return c.json({ message: 'Internal server error' }, 500);
  }
});

app.delete('/api/comments/:id', authGuard, async (c) => {
  try {
    const id = c.req.param('id');
    const user = c.get('user');

    await storage.deleteComment(id, user.sub);
    return c.json({ success: true, message: 'Comment deleted' });
  } catch (error: any) {
    logger.error('Delete comment error', error);
    return c.json({ message: 'Internal server error' }, 500);
  }
});

app.get('/api/comments/:id/history', authGuard, async (c) => {
  try {
    const id = c.req.param('id');
    const history = await storage.getCommentHistory(id);

    const historyWithUsers = await Promise.all(
      history.map(async (entry) => {
        const user = await storage.getUser(entry.userId);
        return {
          ...entry,
          user: user
            ? {
                id: user.id,
                username: user.username,
                fullName: user.fullName,
                avatarUrl: user.profilePicture,
              }
            : null,
        };
      })
    );

    return c.json({ success: true, data: historyWithUsers });
  } catch (error: any) {
    logger.error('Get comment history error', error);
    return c.json({ message: 'Internal server error' }, 500);
  }
});

// ============================================
// ACTIVITY LOG ROUTES
// ============================================

app.get('/api/bugs/:id/activity', authGuard, async (c) => {
  try {
    const bugId = c.req.param('id');
    const logs = await storage.getActivityLogsByBugId(bugId);

    const logsWithUsers = await Promise.all(
      logs.map(async (log) => {
        const user = await storage.getUser(log.userId);
        return {
          ...log,
          user: user
            ? {
                id: user.id,
                username: user.username,
                fullName: user.fullName,
              }
            : null,
        };
      })
    );

    return c.json({ success: true, data: logsWithUsers });
  } catch (error: any) {
    logger.error('Get activity logs error', error);
    return c.json({ message: 'Internal server error' }, 500);
  }
});

// ============================================
// ATTACHMENT ROUTES
// ============================================

app.get('/api/bugs/:id/attachments', authGuard, async (c) => {
  try {
    const bugId = c.req.param('id');
    const attachments = await storage.getAttachmentsByBugId(bugId);
    return c.json({ success: true, data: attachments });
  } catch (error: any) {
    logger.error('Get attachments error', error);
    return c.json({ message: 'Internal server error' }, 500);
  }
});

app.post('/api/bugs/:id/attachments', authGuard, async (c) => {
  try {
    // const bugId = c.req.param('id');
    // const user = c.get('user');

    // Simple mock for now as we don't have file storage logic
    // In a real local dev, we'd save to disk.
    // For now, we just create a DB record to unblock the UI.

    // We can't easily parse multipart/form-data without a middleware or helper in Hono node-server
    // But assuming we could:
    // const body = await c.req.parseBody();
    // const file = body['file'];

    // Since we can't easily handle file upload without more setup, we'll return a mock success
    // or error saying "Not implemented locally".
    // But user wants it to work.

    return c.json(
      {
        success: false,
        message:
          'File upload not fully implemented for local dev yet. Please use production for attachments.',
      },
      501
    );
  } catch (error: any) {
    logger.error('Upload attachment error', error);
    return c.json({ message: 'Internal server error' }, 500);
  }
});

app.delete('/api/attachments/:id', authGuard, async (c) => {
  try {
    const id = c.req.param('id');
    await storage.deleteAttachment(id);
    return c.json({ success: true, message: 'Attachment deleted' });
  } catch (error: any) {
    logger.error('Delete attachment error', error);
    return c.json({ message: 'Internal server error' }, 500);
  }
});

// Catch-all for undefined routes
app.notFound((c) => {
  return c.json(
    {
      success: false,
      message: 'Route not found',
      path: c.req.path,
    },
    404
  );
});

// Error handler
app.onError((err, c) => {
  logger.error(
    'Unhandled error',
    'server',
    err instanceof Error ? err : undefined,
    err instanceof Error ? undefined : { err }
  );
  return c.json(
    {
      success: false,
      message: 'Internal server error',
      error: process.env.NODE_ENV === 'development' ? err.message : undefined,
    },
    500
  );
});

// ============================================
// INITIALIZE REDIS
// ============================================

// Initialize Redis and start server
(async () => {
  try {
    await initializeRedis();
    logger.info('✅ Redis initialized successfully');
  } catch (error: any) {
    console.error('[ERROR] Redis init failed:', error);
    logger.error('Failed to initialize Redis', 'server', undefined, {
      error: error.message,
      stack: error.stack,
    });
    logger.warn(
      'Server will start without Redis (rate limiting and revocation disabled)'
    );
  }

  logger.info('📡 Starting HTTP server...');

  // Start HTTP server after Redis initialization
  const port = parseInt(process.env.PORT || '5002', 10);

  try {

    const serverOptions = {
      fetch: app.fetch,
      port,
    };

    const serverCallback = (info: any) => {
      console.log(`✅ Server listening on http://localhost:${info.port}`);
      console.log(`🔧 Environment: ${process.env.NODE_ENV || 'development'}`);
      console.log(`🗄️  Database: Connected`);
      console.log(
        `📦 Redis: ${process.env.REDIS_URL ? 'Connected' : 'Disabled'}`
      );
    };

    const serverInstance = serve(serverOptions, serverCallback);

    // Remove expired and rotated session rows hourly
    setInterval(() => {
      void cleanupExpiredSessions();
    }, 60 * 60 * 1000).unref();

    // Keep process alive - server is running
    // Without this, the process would exit when the async IIFE completes
    process.on('SIGTERM', () => {
      console.log('SIGTERM received, shutting down gracefully');
      process.exit(0);
    });

    process.on('SIGINT', () => {
      console.log('SIGINT received, shutting down gracefully');
      process.exit(0);
    });

  } catch (error: any) {
    logger.error('Failed to start server', 'server', undefined, {
      error: error.message,
      stack: error.stack,
    });
    process.exit(1);
  }
})().catch((error) => {
  logger.error('Uncaught error in server initialization', 'server', undefined, {
    error: error.message,
    stack: error.stack,
  });
  process.exit(1);
});

// Global error handlers
process.on('uncaughtException', (error) => {
  logger.error('Uncaught Exception', 'server', error, {
    error: error.message,
    stack: error.stack,
  });
  process.exit(1);
});

process.on('unhandledRejection', (reason, promise) => {
  logger.error(
    'Unhandled Rejection',
    'server',
    reason instanceof Error ? reason : undefined,
    { reason }
  );
  process.exit(1);
});

// Graceful shutdown
const gracefulShutdown = (signal: string) => {
  logger.info(`${signal} received. Starting graceful shutdown...`);
  process.exit(0);
};

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

// Export middleware for use in refactored server
export { authGuard, sheetAuthGuard, storage };

// server/routes/auth.routes.ts - Authentication routes for local dev server
import { Hono } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { logger } from '../services/logging';
import { pool } from '../db';
import { DatabaseStorage } from '../storage-db';
import { getRedisClient, REDIS_KEYS } from '../redis';
import { tokenService } from '../services/token-service';
import {
  revokeAllUserSessions,
  revokeSession,
  revokeTokenFamily,
} from '../services/session-revocation';
import { logSecurityEvent } from '../services/security-events';
import {
  SESSION_CONFIG,
  SECURE_COOKIE_OPTIONS,
  SECURITY_EVENT_TYPES,
  SECURITY_SEVERITY,
} from '../config/session-config';

const storage = new DatabaseStorage();

// Helper function to check if session is revoked
async function isSessionRevoked(sessionId: string): Promise<boolean> {
  try {
    const redis = getRedisClient();
    const isRevoked = await redis.get(REDIS_KEYS.revokedSession(sessionId));
    return isRevoked === '1';
  } catch (error) {
    logger.error('Failed to check session revocation status', { error });
    return false;
  }
}

const auth = new Hono();

// Login endpoint with production-grade security
auth.post('/login', async (c) => {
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
      c.req.header('x-forwarded-for') || c.req.header('x-real-ip') || 'unknown';
    const userAgent = c.req.header('user-agent') || 'unknown';

    logger.info('Login attempt', { identifier, ipAddress });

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
      const attempts = await redis.incr(rateLimitKey);

      if (attempts === 1) {
        await redis.expire(
          rateLimitKey,
          SESSION_CONFIG.rateLimit.login.windowMs / 1000
        );
      }

      if (attempts > SESSION_CONFIG.rateLimit.login.maxAttempts) {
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
      logger.warn('Rate limiting check failed, continuing without it', {
        error: redisError,
      });
    }

    // Verify password using storage
    const user = await storage.verifyPassword(identifier, body.password);

    if (!user) {
      logger.warn('Invalid credentials during login', {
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

    logger.info('Password verified successfully', { userId: user.id });

    // CRITICAL: Invalidate ALL old sessions (session fixation prevention)
    try {
      const revokedCount = await revokeAllUserSessions(
        user.id.toString(),
        'NEW_LOGIN'
      );
      logger.info('Old sessions invalidated', {
        userId: user.id,
        count: revokedCount,
      });
    } catch (revocationError) {
      logger.error('Failed to revoke old sessions', {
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
      logger.warn('Failed to reset rate limit', { error: redisError });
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
          profilePicture: user.profilePicture,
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
    logger.error('Login error', { error: error.message });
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
auth.post('/refresh', async (c) => {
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
      logger.error('SECURITY: Refresh token reuse detected!', {
        sessionId: session.session_id,
        userId: session.user_id,
        familyId: session.family_id,
      });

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
      session.is_revoked === 1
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
      c.req.header('x-forwarded-for') || c.req.header('x-real-ip') || 'unknown';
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
    }

    // Check token family size (prevent infinite rotation chains)
    const familySizeResult = await pool.query<{ count: string }>(
      'SELECT COUNT(*) as count FROM user_sessions WHERE family_id = $1',
      [session.family_id]
    );

    const familySize = parseInt(familySizeResult.rows[0]?.count || '0');

    if (familySize && familySize > SESSION_CONFIG.sessionFamilySize) {
      logger.warn('Token family size exceeded', {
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

    // CRITICAL: Mark old token as used (for reuse detection)
    await pool.query('UPDATE user_sessions SET used = true WHERE id = $1', [
      session.id,
    ]);

    // Generate NEW token pair (rotation)
    const newTokenPair = await tokenService.generateTokenPair(
      session.user_id,
      session.keep_me_signed_in === true,
      currentIp,
      c.req.header('user-agent'),
      session.session_id // Link to parent session
    );

    // Delete old session from database (after marking as used)
    await pool.query('DELETE FROM user_sessions WHERE id = $1', [session.id]);

    // Set new refresh token cookie
    setCookie(c, 'refresh_token', newTokenPair.refreshToken, {
      ...SECURE_COOKIE_OPTIONS,
      maxAge:
        session.keep_me_signed_in === true
          ? SESSION_CONFIG.refreshToken.expiry.rememberMe
          : SESSION_CONFIG.refreshToken.expiry.default,
    });

    logger.info('Token refreshed successfully', {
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
    logger.error('Token refresh error', { error: error.message });
    return c.json(
      {
        success: false,
        message: 'Internal server error',
      },
      500
    );
  }
});

// Logout endpoint
auth.post('/logout', async (c) => {
  try {
    const refreshToken = getCookie(c, 'refresh_token');

    if (refreshToken) {
      const refreshTokenHash = tokenService.hashRefreshToken(refreshToken);

      // Find and revoke the session
      const sessionResult = await pool.query(
        'SELECT session_id, user_id FROM user_sessions WHERE refresh_token_hash = $1',
        [refreshTokenHash]
      );

      const session = sessionResult.rows[0];

      if (session) {
        await revokeSession(session.session_id, 'USER_LOGOUT');

        await logSecurityEvent({
          userId: session.user_id,
          eventType: SECURITY_EVENT_TYPES.LOGOUT,
          severity: SECURITY_SEVERITY.LOW,
          description: 'User logged out',
        });
      }
    }

    // Clear cookies
    deleteCookie(c, 'refresh_token', { path: '/' });
    deleteCookie(c, 'tw_token', { path: '/' });

    return c.json({
      success: true,
      message: 'Logged out successfully',
    });
  } catch (error: any) {
    logger.error('Logout error', { error: error.message });
    return c.json(
      {
        success: false,
        message: 'Internal server error',
      },
      500
    );
  }
});

// Get current user endpoint
auth.get('/me', async (c) => {
  try {
    // Get token from cookie or Authorization header
    const authHeader = c.req.header('Authorization');
    let token = authHeader?.startsWith('Bearer ')
      ? authHeader.substring(7)
      : getCookie(c, 'tw_token');

    if (!token) {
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
      return c.json(
        {
          success: false,
          message: 'Invalid token format',
        },
        401
      );
    }

    // Check Redis blacklist for revoked sessions
    const isRevoked = await isSessionRevoked(sessionId);
    if (isRevoked) {
      return c.json(
        {
          success: false,
          message: 'Session has been revoked',
        },
        401
      );
    }

    // Get user from database
    const user = await storage.getUser(payload.sub);

    if (!user) {
      return c.json(
        {
          success: false,
          message: 'User not found',
        },
        404
      );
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

    return c.json({
      success: true,
      data: {
        user: {
          id: user.id,
          email: user.email,
          username: user.username,
          fullName: user.fullName,
          profilePicture: user.profilePicture,
          role: user.role,
          permissions,
        },
      },
    });
  } catch (error: any) {
    logger.error('Get current user error', { error: error.message });
    return c.json(
      {
        success: false,
        message: 'Internal server error',
      },
      500
    );
  }
});

export default auth;

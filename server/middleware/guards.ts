// server/middleware/guards.ts - Auth guards extracted for modular use
import { getCookie, deleteCookie } from 'hono/cookie';
import { pool } from '../db';
import { logger } from '../services/logging';
import { getRedisClient, REDIS_KEYS } from '../redis';
import { tokenService } from '../services/token-service';
import {
  SESSION_CONFIG,
  SECURITY_EVENT_TYPES,
  SECURITY_SEVERITY,
} from '../config/session-config';
import { logSecurityEvent } from '../services/security-events';

// Helper: Check if session is revoked in Redis blacklist
async function isSessionRevoked(sessionId: string): Promise<boolean> {
  const redis = getRedisClient();
  const isRevoked = await redis.get(REDIS_KEYS.revokedSession(sessionId));
  return isRevoked === '1';
}

// Helper: Revoke a session
async function revokeSession(sessionId: string, reason: string): Promise<void> {
  try {
    const result = await pool.query(
      'SELECT id, user_id, expires_at FROM user_sessions WHERE session_id = $1',
      [sessionId]
    );

    const session = result.rows[0];
    if (!session) {
      logger.warn(`Session not found for revocation: ${sessionId}`);
      return;
    }

    const expiresAt = new Date(session.expires_at);
    const ttl = Math.max(
      0,
      Math.floor((expiresAt.getTime() - Date.now()) / 1000)
    );

    if (ttl > 0) {
      const redis = getRedisClient();
      await redis.setEx(REDIS_KEYS.revokedSession(sessionId), ttl, '1');
      logger.info(
        `Session ${sessionId} added to Redis blacklist, TTL: ${ttl}, reason: ${reason}`
      );
    }

    await pool.query(
      'UPDATE user_sessions SET is_revoked = true, revocation_reason = $1 WHERE session_id = $2',
      [reason, sessionId]
    );

    logger.info(`Session ${sessionId} revoked successfully, reason: ${reason}`);
  } catch (error: any) {
    logger.error(`Failed to revoke session: ${error.message}`);
    throw error;
  }
}

/**
 * Production-grade authentication guard
 * Validates JWT token, checks session status, and handles timeouts
 */
export const authGuard = async (c: any, next: any) => {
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
        logger.warn(
          `Revoked session attempted access - SessionID: ${sessionId}, UserID: ${payload.sub}`
        );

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
    } catch (redisError: any) {
      logger.error(
        `Redis blacklist check failed: ${redisError?.message || redisError}`
      );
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
        logger.warn(`Session not found in database - SessionID: ${sessionId}`);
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
        logger.info(
          `Session expired (absolute timeout) - SessionID: ${sessionId}`
        );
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
        logger.info(
          `Session expired (idle timeout) - SessionID: ${sessionId}, IdleTime: ${idleTime}s`
        );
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
      logger.error(
        `Session validation failed - Error: ${dbError.message}, SessionID: ${sessionId}`
      );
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
    logger.info(
      `Auth guard passed - UserID: ${payload.sub}, SessionID: ${sessionId}`
    );

    await next();
  } catch (error: any) {
    logger.error(`Auth guard error: ${error.message}`);
    return c.json(
      {
        success: false,
        message: 'Authentication failed',
      },
      401
    );
  }
};

/**
 * Sheet integration auth guard
 * Allows requests with valid sheet token OR falls back to standard auth
 */
export const sheetAuthGuard = async (c: any, next: any) => {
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

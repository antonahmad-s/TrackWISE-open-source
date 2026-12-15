import { pool } from '../db';
import { getRedisClient, REDIS_KEYS } from '../redis';
import { logger } from '../lib/logger';

/**
 * Session Revocation Service
 *
 * Provides centralized session revocation with Redis blacklist
 * for immediate token invalidation across all servers.
 */

/**
 * Revoke a single session
 *
 * @param sessionId - Session ID to revoke
 * @param reason - Reason for revocation (for audit log)
 */
export async function revokeSession(
  sessionId: string,
  reason: string
): Promise<void> {
  try {
    // Get session details
    const result = await pool.query(
      'SELECT id, user_id, expires_at FROM user_sessions WHERE session_id = $1',
      [sessionId]
    );

    const session = result.rows[0];

    if (!session) {
      logger.warn('Session not found for revocation', { sessionId, reason });
      return;
    }

    // Calculate TTL for Redis blacklist (remaining token lifetime)
    const expiresAt = new Date(session.expires_at);
    const ttl = Math.max(
      0,
      Math.floor((expiresAt.getTime() - Date.now()) / 1000)
    );

    // Add to Redis blacklist if token is still valid
    if (ttl > 0) {
      const redis = getRedisClient();
      await redis.setEx(REDIS_KEYS.revokedSession(sessionId), ttl, '1');
      logger.info('Session added to Redis blacklist', {
        sessionId,
        ttl,
        reason,
      });
    }

    // Mark as revoked in database
    await db.run(
      `UPDATE user_sessions 
       SET is_revoked = 1, 
           revoked_at = datetime('now'), 
           revocation_reason = ?
       WHERE session_id = ?`,
      [reason, sessionId]
    );

    logger.info('Session revoked successfully', {
      sessionId,
      userId: session.user_id,
      reason,
    });
  } catch (error: any) {
    logger.error('Session revocation failed', {
      sessionId,
      reason,
      error: error.message,
    });
    throw error;
  }
}

/**
 * Revoke entire token family (for security violations)
 *
 * Used when refresh token reuse is detected, indicating
 * possible token theft. Revokes all sessions in the rotation chain.
 *
 * @param familyId - Family ID of token rotation chain
 * @param reason - Reason for revocation
 */
export async function revokeTokenFamily(
  familyId: string,
  reason: string
): Promise<void> {
  try {
    // Get all sessions in the family
    const result = await pool.query(
      'SELECT session_id FROM user_sessions WHERE family_id = $1',
      [familyId]
    );

    const sessions = result.rows;

    if (!sessions || sessions.length === 0) {
      logger.warn('No sessions found for family', { familyId });
      return;
    }

    // Revoke each session in the family
    for (const session of sessions) {
      await revokeSession(session.session_id, reason);
    }

    logger.warn('Token family revoked', {
      familyId,
      reason,
      sessionCount: sessions.length,
    });
  } catch (error: any) {
    logger.error('Token family revocation failed', {
      familyId,
      reason,
      error: error.message,
    });
    throw error;
  }
}

/**
 * Revoke all sessions for a user
 *
 * Used for "logout from all devices" functionality
 * or when user changes password.
 *
 * @param userId - User ID
 * @param reason - Reason for revocation
 * @returns Number of sessions revoked
 */
export async function revokeAllUserSessions(
  userId: string,
  reason: string
): Promise<number> {
  try {
    // Get all user sessions
    const result = await pool.query(
      'SELECT session_id FROM user_sessions WHERE user_id = $1 AND is_revoked = false',
      [userId]
    );

    const sessions = result.rows;

    if (!sessions || sessions.length === 0) {
      logger.info('No active sessions found for user', { userId });
      return 0;
    }

    // Revoke each session
    for (const session of sessions) {
      await revokeSession(session.session_id, reason);
    }

    logger.info('All user sessions revoked', {
      userId,
      reason,
      sessionCount: sessions.length,
    });

    return sessions.length;
  } catch (error: any) {
    logger.error('User sessions revocation failed', {
      userId,
      reason,
      error: error.message,
    });
    throw error;
  }
}

/**
 * Check if session is revoked
 *
 * Checks Redis blacklist first (fast), then database (fallback)
 *
 * @param sessionId - Session ID to check
 * @returns True if revoked, false otherwise
 */
export async function isSessionRevoked(sessionId: string): Promise<boolean> {
  try {
    // Check Redis blacklist first (fast)
    const redis = getRedisClient();
    const isBlacklisted = await redis.get(REDIS_KEYS.revokedSession(sessionId));

    if (isBlacklisted) {
      return true;
    }

    // Fallback to database check
    const result = await pool.query(
      'SELECT is_revoked FROM user_sessions WHERE session_id = $1',
      [sessionId]
    );

    const session = result.rows[0];
    return session?.is_revoked === true;
  } catch (error: any) {
    logger.error('Session revocation check failed', {
      sessionId,
      error: error.message,
    });
    // Fail secure: treat as revoked if check fails
    return true;
  }
}

/**
 * Clean up expired sessions
 *
 * Should be run periodically (e.g., via cron job)
 * to remove expired sessions from database.
 *
 * @returns Number of sessions cleaned up
 */
export async function cleanupExpiredSessions(): Promise<number> {
  try {
    const result = await pool.query(
      `DELETE FROM user_sessions 
       WHERE expires_at < CURRENT_TIMESTAMP 
       AND is_revoked = false`
    );

    const deletedCount = result.rowCount || 0;

    if (deletedCount > 0) {
      logger.info('Expired sessions cleaned up', { count: deletedCount });
    }

    return deletedCount;
  } catch (error: any) {
    logger.error('Session cleanup failed', { error: error.message });
    return 0;
  }
}

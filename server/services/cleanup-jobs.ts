import { pool } from '../db';
import { logger } from '../lib/logger';
import { cleanupExpiredSessions } from '../services/session-revocation';
import { cleanupOldSecurityEvents } from '../services/security-events';

/**
 * Cleanup Jobs for Session Management
 *
 * Periodic maintenance tasks to keep the database clean:
 * - Remove expired sessions
 * - Archive old security events
 * - Clean up orphaned records
 */

/**
 * Run all cleanup jobs
 * Should be called periodically (e.g., every hour via cron)
 */
export async function runCleanupJobs(): Promise<void> {
  logger.info('Starting cleanup jobs...');

  try {
    // Clean up expired sessions
    const expiredSessions = await cleanupExpiredSessions();
    logger.info('Expired sessions cleaned', { count: expiredSessions });

    // Clean up old security events (keep 90 days)
    const oldEvents = await cleanupOldSecurityEvents(90);
    logger.info('Old security events cleaned', { count: oldEvents });

    // Clean up orphaned refresh tokens (sessions without user)
    const orphanedTokens = await cleanupOrphanedTokens();
    logger.info('Orphaned tokens cleaned', { count: orphanedTokens });

    logger.info('Cleanup jobs completed successfully');
  } catch (error: any) {
    logger.error('Cleanup jobs failed', { error: error.message });
    throw error;
  }
}

/**
 * Clean up orphaned refresh tokens
 * Removes sessions where the user no longer exists
 */
async function cleanupOrphanedTokens(): Promise<number> {
  try {
    const result = await pool.query(`
      DELETE FROM user_sessions
      WHERE user_id NOT IN (
        SELECT id FROM users
      )
    `);

    return result.rowCount || 0;
  } catch (error: any) {
    logger.error('Failed to clean up orphaned tokens', {
      error: error.message,
    });
    return 0;
  }
}

/**
 * Get cleanup job statistics
 * Returns counts of records that would be cleaned
 */
export async function getCleanupStats(): Promise<{
  expiredSessions: number;
  oldEvents: number;
  orphanedTokens: number;
}> {
  try {
    // Count expired sessions
    const expiredResult = await pool.query(`
      SELECT COUNT(*) as count
      FROM user_sessions
      WHERE expires_at < CURRENT_TIMESTAMP
      AND is_revoked = false
    `);

    // Count old security events (> 90 days)
    const eventsResult = await pool.query(`
      SELECT COUNT(*) as count
      FROM security_events
      WHERE created_at < CURRENT_TIMESTAMP - INTERVAL '90 days'
    `);

    // Count orphaned tokens
    const orphanedResult = await pool.query(`
      SELECT COUNT(*) as count
      FROM user_sessions
      WHERE user_id NOT IN (
        SELECT id FROM users
      )
    `);

    return {
      expiredSessions: parseInt(expiredResult.rows[0]?.count || '0'),
      oldEvents: parseInt(eventsResult.rows[0]?.count || '0'),
      orphanedTokens: parseInt(orphanedResult.rows[0]?.count || '0'),
    };
  } catch (error: any) {
    logger.error('Failed to get cleanup stats', { error: error.message });
    return {
      expiredSessions: 0,
      oldEvents: 0,
      orphanedTokens: 0,
    };
  }
}

/**
 * Schedule cleanup jobs to run periodically
 * Runs every hour by default
 */
export function scheduleCleanupJobs(
  intervalMs: number = 60 * 60 * 1000
): NodeJS.Timeout {
  logger.info('Scheduling cleanup jobs', { intervalMs });

  // Run immediately on startup
  runCleanupJobs().catch((error) => {
    logger.error('Initial cleanup failed', { error: error.message });
  });

  // Schedule periodic runs
  return setInterval(() => {
    runCleanupJobs().catch((error) => {
      logger.error('Scheduled cleanup failed', { error: error.message });
    });
  }, intervalMs);
}

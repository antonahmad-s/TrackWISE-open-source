import { pool } from '../db';
import { logger } from '../lib/logger';
import {
  SECURITY_EVENT_TYPES,
  SECURITY_SEVERITY,
  type SecurityEventType,
  type SecuritySeverity,
} from '../config/session-config';

/**
 * Security Event Logging Service
 *
 * Logs all security-relevant events for monitoring, auditing,
 * and incident response.
 */

export interface SecurityEventData {
  userId?: string | null;
  eventType: string;
  severity: SecuritySeverity;
  description: string;
  metadata?: string | Record<string, any>;
  ipAddress?: string;
  userAgent?: string;
}

/**
 * Log a security event
 *
 * @param data - Security event data
 */
export async function logSecurityEvent(data: SecurityEventData): Promise<void> {
  try {
    // Convert metadata object to JSONB if needed
    const metadataJson =
      typeof data.metadata === 'object'
        ? data.metadata
        : data.metadata
        ? JSON.parse(data.metadata)
        : null;

    // Insert into database using PostgreSQL
    await pool.query(
      `INSERT INTO security_events (
        user_id, event_type, severity, description,
        metadata, ip_address, user_agent
      ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        data.userId || null,
        data.eventType,
        data.severity,
        data.description,
        metadataJson,
        data.ipAddress || null,
        data.userAgent || null,
      ]
    );

    // Log to application logger based on severity
    const logData = {
      eventType: data.eventType,
      userId: data.userId,
      severity: data.severity,
      description: data.description,
      ipAddress: data.ipAddress,
    };

    switch (data.severity) {
      case SECURITY_SEVERITY.CRITICAL:
        logger.error('🚨 CRITICAL SECURITY EVENT', logData);
        // TODO: Send immediate alert (email, Slack, PagerDuty, etc.)
        await sendSecurityAlert(data);
        break;

      case SECURITY_SEVERITY.HIGH:
        logger.warn('⚠️ HIGH SEVERITY SECURITY EVENT', logData);
        // TODO: Send alert to security team
        break;

      case SECURITY_SEVERITY.MEDIUM:
        logger.warn('⚡ MEDIUM SEVERITY SECURITY EVENT', logData);
        break;

      case SECURITY_SEVERITY.LOW:
        logger.info('ℹ️ SECURITY EVENT', logData);
        break;
    }
  } catch (error: any) {
    logger.error('Failed to log security event', {
      error: error.message,
      eventData: data,
    });
  }
}

/**
 * Send security alert for critical events
 *
 * @param data - Security event data
 */
async function sendSecurityAlert(data: SecurityEventData): Promise<void> {
  // TODO: Implement alert mechanism
  // Options:
  // 1. Email notification
  // 2. Slack webhook
  // 3. PagerDuty incident
  // 4. SMS alert
  // 5. Discord webhook

  logger.info('Security alert triggered', {
    eventType: data.eventType,
    userId: data.userId,
  });
}

/**
 * Get security events for a user
 *
 * @param userId - User ID
 * @param limit - Maximum number of events to return
 * @returns Array of security events
 */
export async function getUserSecurityEvents(
  userId: string,
  limit: number = 50
): Promise<any[]> {
  try {
    const result = await pool.query(
      `SELECT * FROM security_events 
       WHERE user_id = $1 
       ORDER BY created_at DESC 
       LIMIT $2`,
      [userId, limit]
    );

    return result.rows || [];
  } catch (error: any) {
    logger.error('Failed to get user security events', {
      userId,
      error: error.message,
    });
    return [];
  }
}

/**
 * Get recent critical security events
 *
 * @param hours - Number of hours to look back
 * @param limit - Maximum number of events to return
 * @returns Array of critical security events
 */
export async function getRecentCriticalEvents(
  hours: number = 24,
  limit: number = 100
): Promise<any[]> {
  try {
    const result = await pool.query(
      `SELECT * FROM security_events 
       WHERE severity = 'critical' 
       AND created_at >= CURRENT_TIMESTAMP - INTERVAL '${hours} hours'
       ORDER BY created_at DESC 
       LIMIT $1`,
      [limit]
    );

    return result.rows || [];
  } catch (error: any) {
    logger.error('Failed to get critical security events', {
      error: error.message,
    });
    return [];
  }
}

/**
 * Get security event statistics
 *
 * @param hours - Number of hours to analyze
 * @returns Event statistics by severity
 */
export async function getSecurityEventStats(hours: number = 24): Promise<{
  critical: number;
  high: number;
  medium: number;
  low: number;
  total: number;
}> {
  try {
    const result = await pool.query<{ severity: string; count: string }>(
      `SELECT severity, COUNT(*) as count 
       FROM security_events 
       WHERE created_at >= CURRENT_TIMESTAMP - INTERVAL '${hours} hours'
       GROUP BY severity`
    );

    const stats = {
      critical: 0,
      high: 0,
      medium: 0,
      low: 0,
      total: 0,
    };

    result.rows?.forEach((stat) => {
      const count = parseInt(stat.count);
      stats[stat.severity as keyof typeof stats] = count;
      stats.total += count;
    });

    return stats;
  } catch (error: any) {
    logger.error('Failed to get security event stats', {
      error: error.message,
    });
    return {
      critical: 0,
      high: 0,
      medium: 0,
      low: 0,
      total: 0,
    };
  }
}

/**
 * Clean up old security events
 *
 * @param daysToKeep - Number of days to keep events
 * @returns Number of events deleted
 */
export async function cleanupOldSecurityEvents(
  daysToKeep: number = 90
): Promise<number> {
  try {
    const result = await pool.query(
      `DELETE FROM security_events 
       WHERE created_at < CURRENT_TIMESTAMP - INTERVAL '${daysToKeep} days'`
    );

    const deletedCount = result.rowCount || 0;

    if (deletedCount > 0) {
      logger.info('Old security events cleaned up', {
        count: deletedCount,
        daysToKeep,
      });
    }

    return deletedCount;
  } catch (error: any) {
    logger.error('Security events cleanup failed', {
      error: error.message,
    });
    return 0;
  }
}

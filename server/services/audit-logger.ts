// server/services/audit-logger.ts - Audit Logging Service for Security Events
export class AuditLogger {
  private static instance: AuditLogger;
  private logs: any[] = [];
  private maxLogs: number = 10000;

  constructor() {
    // Don't start cleanup interval automatically in Cloudflare Workers
    // Cleanup will be handled manually or through scheduled tasks
  }

  static getInstance(): AuditLogger {
    if (!AuditLogger.instance) {
      AuditLogger.instance = new AuditLogger();
    }
    return AuditLogger.instance;
  }

  /**
   * Log a security event
   */
  logSecurityEvent(
    eventType: string,
    userId: string | null,
    details: any,
    severity: 'low' | 'medium' | 'high' | 'critical' = 'low',
    ipAddress?: string,
    userAgent?: string
  ): void {
    const logEntry = {
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      eventType,
      userId,
      severity,
      ipAddress,
      userAgent,
      details,
      source: 'worker',
    };

    this.logs.push(logEntry);

    // Keep only the most recent logs
    if (this.logs.length > this.maxLogs) {
      this.logs = this.logs.slice(-this.maxLogs);
    }

    // Audit log recorded
  }

  /**
   * Log authentication events
   */
  logAuthEvent(
    event:
      | 'login_success'
      | 'login_failure'
      | 'logout'
      | 'logout_all'
      | 'token_refresh'
      | 'session_expired',
    userId: string | null,
    details: any,
    ipAddress?: string,
    userAgent?: string
  ): void {
    const severity =
      event === 'login_failure'
        ? 'medium'
        : event === 'session_expired'
          ? 'low'
          : 'low';

    this.logSecurityEvent(
      `auth.${event}`,
      userId,
      details,
      severity,
      ipAddress,
      userAgent
    );
  }

  /**
   * Log authorization events
   */
  logAuthzEvent(
    event: 'permission_denied' | 'admin_action' | 'role_change',
    userId: string,
    resource: string,
    action: string,
    details: any,
    ipAddress?: string,
    userAgent?: string
  ): void {
    const severity =
      event === 'permission_denied'
        ? 'medium'
        : event === 'admin_action'
          ? 'low'
          : 'high';

    this.logSecurityEvent(
      `authz.${event}`,
      userId,
      {
        resource,
        action,
        ...details,
      },
      severity,
      ipAddress,
      userAgent
    );
  }

  /**
   * Log data access events
   */
  logDataAccessEvent(
    event: 'data_read' | 'data_modified' | 'data_deleted' | 'bulk_operation',
    userId: string,
    table: string,
    recordId?: string | number,
    details?: any,
    ipAddress?: string,
    userAgent?: string
  ): void {
    this.logSecurityEvent(
      `data.${event}`,
      userId,
      {
        table,
        recordId,
        ...details,
      },
      'low',
      ipAddress,
      userAgent
    );
  }

  /**
   * Log security incidents
   */
  logSecurityIncident(
    event:
      | 'suspicious_activity'
      | 'rate_limit_exceeded'
      | 'brute_force_attempt'
      | 'sql_injection_attempt'
      | 'xss_attempt',
    userId: string | null,
    details: any,
    ipAddress?: string,
    userAgent?: string
  ): void {
    const severity =
      event === 'brute_force_attempt' ||
      event === 'sql_injection_attempt' ||
      event === 'xss_attempt'
        ? 'critical'
        : 'high';

    this.logSecurityEvent(
      `security.${event}`,
      userId,
      details,
      severity,
      ipAddress,
      userAgent
    );
  }

  /**
   * Log file upload events
   */
  logFileEvent(
    event: 'file_upload' | 'file_download' | 'file_delete',
    userId: string,
    fileName: string,
    fileSize: number,
    fileType: string,
    details?: any,
    ipAddress?: string,
    userAgent?: string
  ): void {
    this.logSecurityEvent(
      `file.${event}`,
      userId,
      {
        fileName,
        fileSize,
        fileType,
        ...details,
      },
      'low',
      ipAddress,
      userAgent
    );
  }

  /**
   * Get audit logs with filtering
   */
  getAuditLogs(
    limit: number = 100,
    eventType?: string,
    userId?: string,
    severity?: string,
    since?: Date
  ): any[] {
    let filteredLogs = [...this.logs];

    if (eventType) {
      filteredLogs = filteredLogs.filter((log) => log.eventType === eventType);
    }

    if (userId) {
      filteredLogs = filteredLogs.filter((log) => log.userId === userId);
    }

    if (severity) {
      filteredLogs = filteredLogs.filter((log) => log.severity === severity);
    }

    if (since) {
      filteredLogs = filteredLogs.filter(
        (log) => new Date(log.timestamp) >= since
      );
    }

    // Sort by timestamp descending
    filteredLogs.sort(
      (a, b) =>
        new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );

    return filteredLogs.slice(0, limit);
  }

  /**
   * Get audit statistics
   */
  getAuditStats(): any {
    const logs = this.logs;
    const now = new Date();
    const last24h = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const last7d = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

    const recentLogs = logs.filter((log) => new Date(log.timestamp) >= last24h);
    const weeklyLogs = logs.filter((log) => new Date(log.timestamp) >= last7d);

    const stats = {
      total: logs.length,
      last24h: recentLogs.length,
      last7d: weeklyLogs.length,
      byEventType: {} as Record<string, number>,
      bySeverity: {
        low: 0,
        medium: 0,
        high: 0,
        critical: 0,
      },
      byUser: {} as Record<string, number>,
      recentIncidents: [] as any[],
    };

    logs.forEach((log) => {
      // Count by event type
      stats.byEventType[log.eventType] =
        (stats.byEventType[log.eventType] || 0) + 1;

      // Count by severity
      if (
        log.severity &&
        ['low', 'medium', 'high', 'critical'].includes(log.severity)
      ) {
        stats.bySeverity[
          log.severity as 'low' | 'medium' | 'high' | 'critical'
        ]++;
      }

      // Count by user
      if (log.userId) {
        stats.byUser[log.userId] = (stats.byUser[log.userId] || 0) + 1;
      }
    });

    // Get recent security incidents
    stats.recentIncidents = logs
      .filter((log) => log.severity === 'high' || log.severity === 'critical')
      .filter((log) => new Date(log.timestamp) >= last7d)
      .slice(-10)
      .map((log) => ({
        id: log.id,
        timestamp: log.timestamp,
        eventType: log.eventType,
        userId: log.userId,
        severity: log.severity,
        ipAddress: log.ipAddress,
        details: log.details,
      }));

    return stats;
  }

  /**
   * Clean up old logs (keep only last 7 days)
   */
  private cleanup(): void {
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - 7);

    this.logs = this.logs.filter(
      (log) => new Date(log.timestamp) >= cutoffDate
    );
  }

  /**
   * Export logs for backup/analysis
   */
  exportLogs(since?: Date): any[] {
    let logsToExport = [...this.logs];

    if (since) {
      logsToExport = logsToExport.filter(
        (log) => new Date(log.timestamp) >= since
      );
    }

    return logsToExport;
  }
}

export const auditLogger = AuditLogger.getInstance();

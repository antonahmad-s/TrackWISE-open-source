import { db } from '../db';
import {
  securityIncidents,
  vulnerabilities,
  insertSecurityIncidentSchema,
  insertVulnerabilitySchema,
  type InsertSecurityIncident,
  type InsertVulnerability,
} from '../../shared/schema';

/**
 * Security Monitoring Service
 * Handles logging and tracking of security events, incidents, and vulnerabilities
 */

export class SecurityMonitoringService {
  /**
   * Log a security incident
   */
  static async logIncident(
    incidentData: InsertSecurityIncident
  ): Promise<void> {
    try {
      // Validate data
      const validatedData = insertSecurityIncidentSchema.parse(incidentData);

      await db.insert(securityIncidents).values({
        ...validatedData,
        metadata: JSON.stringify({
          userAgent: incidentData.metadata?.userAgent,
          ipAddress: incidentData.metadata?.ipAddress,
          sessionId: incidentData.metadata?.sessionId,
          timestamp: new Date().toISOString(),
        }),
      });

      console.error(
        `🚨 SECURITY INCIDENT: ${validatedData.type} - ${validatedData.title}`
      );
    } catch (error) {
      console.error('Failed to log security incident:', error);
      // Don't throw - logging failures shouldn't break the app
    }
  }

  /**
   * Log a vulnerability finding
   */
  static async logVulnerability(vulnData: InsertVulnerability): Promise<void> {
    try {
      const validatedData = insertVulnerabilitySchema.parse(vulnData);

      await db.insert(vulnerabilities).values({
        ...validatedData,
        metadata: JSON.stringify({
          source: validatedData.source,
          discoveredAt: new Date().toISOString(),
        }),
      });

      console.warn(
        `⚠️ VULNERABILITY: ${validatedData.severity} - ${validatedData.title}`
      );
    } catch (error) {
      console.error('Failed to log vulnerability:', error);
    }
  }

  /**
   * Log authentication failure
   */
  static async logAuthFailure(
    username: string,
    ipAddress: string,
    userAgent?: string,
    reason?: string
  ): Promise<void> {
    await this.logIncident({
      type: 'unauthorized_access',
      severity: 'low',
      title: 'Authentication Failure',
      description: `Failed login attempt for user: ${username}`,
      detectedBy: 'auth_system',
      metadata: {
        username,
        ipAddress,
        userAgent,
        reason: reason || 'Invalid credentials',
      },
    });
  }

  /**
   * Log suspicious activity (potential attack)
   */
  static async logSuspiciousActivity(
    activity: string,
    severity: 'low' | 'medium' | 'high' | 'critical',
    details: {
      ipAddress?: string;
      userAgent?: string;
      sessionId?: string;
      userId?: string;
      endpoint?: string;
      payload?: any;
    }
  ): Promise<void> {
    const incidentType = this.classifyActivity(activity);

    await this.logIncident({
      type: incidentType,
      severity,
      title: `Suspicious Activity: ${activity}`,
      description: `Detected suspicious activity: ${activity}`,
      detectedBy: 'security_monitor',
      metadata: details,
    });
  }

  /**
   * Classify activity type for incident logging
   */
  private static classifyActivity(
    activity: string
  ): InsertSecurityIncident['type'] {
    const activityLower = activity.toLowerCase();

    if (activityLower.includes('sql') || activityLower.includes('injection')) {
      return 'sql_injection';
    }
    if (activityLower.includes('xss') || activityLower.includes('script')) {
      return 'xss';
    }
    if (activityLower.includes('csrf') || activityLower.includes('token')) {
      return 'csrf';
    }
    if (activityLower.includes('brute') || activityLower.includes('force')) {
      return 'brute_force';
    }
    if (activityLower.includes('ddos') || activityLower.includes('flood')) {
      return 'ddos';
    }
    if (activityLower.includes('malware') || activityLower.includes('virus')) {
      return 'malware';
    }
    if (
      activityLower.includes('unauthorized') ||
      activityLower.includes('access')
    ) {
      return 'unauthorized_access';
    }

    return 'other';
  }

  /**
   * Log rate limit exceeded
   */
  static async logRateLimitExceeded(
    ipAddress: string,
    endpoint: string,
    userAgent?: string
  ): Promise<void> {
    await this.logIncident({
      type: 'brute_force',
      severity: 'medium',
      title: 'Rate Limit Exceeded',
      description: `Rate limit exceeded for endpoint: ${endpoint}`,
      detectedBy: 'rate_limiter',
      metadata: {
        ipAddress,
        endpoint,
        userAgent,
      },
    });
  }

  /**
   * Log CSRF attempt
   */
  static async logCSRFAttempt(
    sessionId: string,
    ipAddress: string,
    endpoint: string,
    userAgent?: string
  ): Promise<void> {
    await this.logIncident({
      type: 'csrf',
      severity: 'high',
      title: 'CSRF Attack Attempt',
      description: `CSRF token validation failed for endpoint: ${endpoint}`,
      detectedBy: 'csrf_protection',
      metadata: {
        sessionId,
        ipAddress,
        endpoint,
        userAgent,
      },
    });
  }

  /**
   * Log file upload security issue
   */
  static async logFileUploadIssue(
    filename: string,
    fileType: string,
    reason: string,
    userId?: string,
    ipAddress?: string
  ): Promise<void> {
    await this.logIncident({
      type: 'other',
      severity: 'medium',
      title: 'File Upload Security Issue',
      description: `File upload blocked: ${reason}`,
      detectedBy: 'file_upload_validator',
      metadata: {
        filename,
        fileType,
        reason,
        userId,
        ipAddress,
      },
    });
  }

  /**
   * Get recent security incidents
   */
  static async getRecentIncidents(limit: number = 50) {
    try {
      const incidents = await db
        .select()
        .from(securityIncidents)
        .orderBy(securityIncidents.detectedAt, 'desc')
        .limit(limit);

      return incidents.map((incident) => ({
        ...incident,
        metadata: incident.metadata ? JSON.parse(incident.metadata) : null,
      }));
    } catch (error) {
      console.error('Failed to get recent incidents:', error);
      return [];
    }
  }

  /**
   * Get active vulnerabilities
   */
  static async getActiveVulnerabilities() {
    try {
      const vulns = await db
        .select()
        .from(vulnerabilities)
        .whereInArray(vulnerabilities.status, [
          'open',
          'acknowledged',
          'in_progress',
        ])
        .orderBy(vulnerabilities.severity, 'desc');

      return vulns.map((vuln) => ({
        ...vuln,
        metadata: vuln.metadata ? JSON.parse(vuln.metadata) : null,
      }));
    } catch (error) {
      console.error('Failed to get active vulnerabilities:', error);
      return [];
    }
  }

  /**
   * Get incident statistics
   */
  static async getIncidentStats() {
    try {
      const incidents = await db.select().from(securityIncidents);

      const stats = {
        totalIncidents: incidents.length,
        bySeverity: {
          critical: 0,
          high: 0,
          medium: 0,
          low: 0,
        },
        byType: {} as Record<string, number>,
        recentCount: incidents.filter((i) => {
          const daysSince =
            (Date.now() - new Date(i.detectedAt).getTime()) /
            (1000 * 60 * 60 * 24);
          return daysSince <= 7;
        }).length,
      };

      incidents.forEach((incident) => {
        // Count by severity
        stats.bySeverity[incident.severity] =
          (stats.bySeverity[incident.severity] || 0) + 1;

        // Count by type
        stats.byType[incident.type] = (stats.byType[incident.type] || 0) + 1;
      });

      return stats;
    } catch (error) {
      console.error('Failed to get incident stats:', error);
      return {
        totalIncidents: 0,
        bySeverity: { critical: 0, high: 0, medium: 0, low: 0 },
        byType: {},
        recentCount: 0,
      };
    }
  }

  /**
   * Get vulnerability statistics
   */
  static async getVulnerabilityStats() {
    try {
      const vulns = await db.select().from(vulnerabilities);

      const stats = {
        totalVulnerabilities: vulns.length,
        activeCount: vulns.filter((v) =>
          ['open', 'acknowledged', 'in_progress'].includes(v.status)
        ).length,
        resolvedCount: vulns.filter((v) => v.status === 'resolved').length,
        bySeverity: {
          critical: 0,
          high: 0,
          medium: 0,
          low: 0,
        },
        byStatus: {} as Record<string, number>,
      };

      vulns.forEach((vuln) => {
        stats.bySeverity[vuln.severity] =
          (stats.bySeverity[vuln.severity] || 0) + 1;
        stats.byStatus[vuln.status] = (stats.byStatus[vuln.status] || 0) + 1;
      });

      return stats;
    } catch (error) {
      console.error('Failed to get vulnerability stats:', error);
      return {
        totalVulnerabilities: 0,
        activeCount: 0,
        resolvedCount: 0,
        bySeverity: { critical: 0, high: 0, medium: 0, low: 0 },
        byStatus: {},
      };
    }
  }

  /**
   * Get recent security activity
   */
  static async getRecentActivity(limit: number = 20) {
    try {
      const incidents = await db
        .select()
        .from(securityIncidents)
        .orderBy(securityIncidents.detectedAt, 'desc')
        .limit(limit);

      return incidents.map((incident) => ({
        id: incident.id,
        type: 'incident',
        title: incident.title,
        description: incident.description,
        severity: incident.severity,
        timestamp: incident.detectedAt,
        metadata: incident.metadata ? JSON.parse(incident.metadata) : null,
      }));
    } catch (error) {
      console.error('Failed to get recent activity:', error);
      return [];
    }
  }

  /**
   * Get paginated incidents with filters
   */
  static async getIncidents(
    options: {
      page?: number;
      limit?: number;
      severity?: string;
      type?: string;
    } = {}
  ) {
    try {
      const { page = 1, limit = 20, severity, type } = options;
      const offset = (page - 1) * limit;

      let query = db.select().from(securityIncidents);

      if (severity) {
        query = query.where(securityIncidents.severity, '=', severity);
      }

      if (type) {
        query = query.where(securityIncidents.type, '=', type);
      }

      const incidents = await query
        .orderBy(securityIncidents.detectedAt, 'desc')
        .limit(limit)
        .offset(offset);

      // Get total count for pagination
      let countQuery = db.$count(securityIncidents);

      if (severity) {
        countQuery = countQuery.where(
          securityIncidents.severity,
          '=',
          severity
        );
      }

      if (type) {
        countQuery = countQuery.where(securityIncidents.type, '=', type);
      }

      const total = await countQuery;

      return {
        incidents: incidents.map((incident) => ({
          ...incident,
          metadata: incident.metadata ? JSON.parse(incident.metadata) : null,
        })),
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
        },
      };
    } catch (error) {
      console.error('Failed to get incidents:', error);
      return {
        incidents: [],
        pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
      };
    }
  }

  /**
   * Get all vulnerabilities
   */
  static async getVulnerabilities() {
    try {
      const vulns = await db
        .select()
        .from(vulnerabilities)
        .orderBy(vulnerabilities.severity, 'desc')
        .orderBy(vulnerabilities.createdAt, 'desc');

      return vulns.map((vuln) => ({
        ...vuln,
        metadata: vuln.metadata ? JSON.parse(vuln.metadata) : null,
      }));
    } catch (error) {
      console.error('Failed to get vulnerabilities:', error);
      return [];
    }
  }

  /**
   * Resolve an incident
   */
  static async resolveIncident(
    incidentId: number,
    resolvedBy: string,
    resolution: string
  ): Promise<boolean> {
    try {
      const result = await db
        .update(securityIncidents)
        .set({
          status: 'resolved',
          resolvedAt: new Date(),
          resolvedBy,
          resolution,
        })
        .where(securityIncidents.id, '=', incidentId);

      return result.rowCount > 0;
    } catch (error) {
      console.error('Failed to resolve incident:', error);
      return false;
    }
  }

  /**
   * Report a new vulnerability
   */
  static async reportVulnerability(vulnData: {
    title: string;
    description: string;
    severity: 'critical' | 'high' | 'medium' | 'low';
    affectedComponent?: string;
    cve?: string;
    reportedBy: string;
  }): Promise<number | null> {
    try {
      const result = await db.insert(vulnerabilities).values({
        title: vulnData.title,
        description: vulnData.description,
        severity: vulnData.severity,
        status: 'open',
        affectedComponent: vulnData.affectedComponent,
        cve: vulnData.cve,
        reportedBy: vulnData.reportedBy,
        metadata: JSON.stringify({
          reportedAt: new Date().toISOString(),
          source: 'manual_report',
        }),
      });

      return result.insertId;
    } catch (error) {
      console.error('Failed to report vulnerability:', error);
      return null;
    }
  }

  /**
   * Get security statistics for charts and reports
   */
  static async getSecurityStats(period: string = '7d') {
    try {
      const days = period === '1d' ? 1 : period === '30d' ? 30 : 7;
      const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

      const incidents = await db
        .select()
        .from(securityIncidents)
        .where(securityIncidents.detectedAt, '>=', since);

      const vulns = await db
        .select()
        .from(vulnerabilities)
        .where(vulnerabilities.createdAt, '>=', since);

      // Group incidents by day
      const incidentByDay = incidents.reduce((acc, incident) => {
        const day = new Date(incident.detectedAt).toISOString().split('T')[0];
        acc[day] = (acc[day] || 0) + 1;
        return acc;
      }, {} as Record<string, number>);

      // Group by severity
      const severityStats = incidents.reduce((acc, incident) => {
        acc[incident.severity] = (acc[incident.severity] || 0) + 1;
        return acc;
      }, {} as Record<string, number>);

      // Group by type
      const typeStats = incidents.reduce((acc, incident) => {
        acc[incident.type] = (acc[incident.type] || 0) + 1;
        return acc;
      }, {} as Record<string, number>);

      return {
        period,
        totalIncidents: incidents.length,
        totalVulnerabilities: vulns.length,
        incidentsByDay,
        incidentsBySeverity: severityStats,
        incidentsByType: typeStats,
        topTypes: Object.entries(typeStats)
          .sort(([, a], [, b]) => b - a)
          .slice(0, 5),
        generatedAt: new Date().toISOString(),
      };
    } catch (error) {
      console.error('Failed to get security stats:', error);
      return {
        period,
        totalIncidents: 0,
        totalVulnerabilities: 0,
        incidentsByDay: {},
        incidentsBySeverity: {},
        incidentsByType: {},
        topTypes: [],
        generatedAt: new Date().toISOString(),
      };
    }
  }
}

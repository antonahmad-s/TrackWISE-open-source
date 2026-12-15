import type {
  SecurityDashboardData,
  Incident,
  IncidentSeverity,
  IncidentStatus,
} from '@/types/security';

interface APIResponse {
  summary?: {
    totalIncidents: number;
    criticalIncidents: number;
    highIncidents: number;
    activeVulnerabilities?: number;
    lastUpdated?: string;
  };
  incidentStats?: {
    totalIncidents?: number;
    bySeverity?: {
      critical: number;
      high: number;
      medium: number;
      low: number;
    };
    byStatus: {
      open?: number;
      investigating?: number;
      resolved?: number;
    };
  };
  recentIncidents?: Array<{
    id: number;
    type?: string;
    severity?: string;
    description?: string;
    title?: string;
    status?: string;
    createdAt?: string;
  }>;
  recentActivity?: unknown[];
  vulnerabilityStats?: {
    activeCount?: number;
    bySeverity?: {
      critical: number;
      high: number;
      medium: number;
      low: number;
    };
  };
  stats?: {
    activeUsers?: number;
    failedLogins?: number;
    blockedIPs?: number;
    totalAuthLogs?: number;
  };
}

export function transformDashboardData(
  apiData: APIResponse | null | undefined
): SecurityDashboardData {
  // Handle null/undefined apiData gracefully
  if (!apiData) {
    console.warn('[SecurityTransformer] Received null/undefined API data');
    return getFallbackDashboardData();
  }

  const totalIncidents =
    apiData.summary?.totalIncidents ||
    apiData.incidentStats?.totalIncidents ||
    0;
  const criticalIncidents =
    apiData.summary?.criticalIncidents ||
    apiData.incidentStats?.bySeverity?.critical ||
    0;
  const highIncidents =
    apiData.summary?.highIncidents ||
    apiData.incidentStats?.bySeverity?.high ||
    0;
  const activeIncidents = apiData.incidentStats?.byStatus?.open || 0;

  return {
    stats: {
      totalIncidents,
      activeIncidents,
      resolvedIncidents: apiData.incidentStats?.byStatus?.resolved || 0,
      criticalIncidents,
      totalAuthLogs: apiData.stats?.totalAuthLogs || 0,
      failedLogins: apiData.stats?.failedLogins || 0,
      blockedIPs: apiData.stats?.blockedIPs || 0,
      activeUsers: apiData.stats?.activeUsers || 0,
    },
    threatLevel: {
      level: calculateThreatLevel(
        criticalIncidents,
        highIncidents,
        activeIncidents
      ),
      score: calculateThreatScore(criticalIncidents, highIncidents),
      description: `${totalIncidents} total incidents detected`,
    },
    recentIncidents: (apiData.recentIncidents || []).map(transformIncident),
    recentAlerts: [], // TODO: Add to API
  };
}

function getFallbackDashboardData(): SecurityDashboardData {
  return {
    stats: {
      totalIncidents: 0,
      activeIncidents: 0,
      resolvedIncidents: 0,
      criticalIncidents: 0,
      totalAuthLogs: 0,
      failedLogins: 0,
      blockedIPs: 0,
      activeUsers: 0,
    },
    threatLevel: {
      level: 'low',
      score: 100,
      description: 'System monitoring active',
    },
    recentIncidents: [],
    recentAlerts: [],
  };
}

function calculateThreatLevel(
  critical: number,
  high: number,
  active: number
): IncidentSeverity {
  if (critical > 0) return 'critical';
  if (high > 0) return 'high';
  if (active > 0) return 'medium';
  return 'low';
}

function calculateThreatScore(critical: number, high: number): number {
  return Math.max(0, Math.min(100, 100 - critical * 20 - high * 10));
}

export function transformIncident(raw: unknown): Incident {
  // Type guard
  if (!raw || typeof raw !== 'object') {
    return {
      _tag: 'invalid',
      id: Math.random(), // Fallback ID
      errors: ['Invalid incident data structure'],
    };
  }

  const incident = raw as Record<string, unknown>;
  const errors: string[] = [];

  // Validate required fields
  if (typeof incident.id !== 'number') {
    errors.push('Invalid or missing incident ID');
  }
  if (!incident.type || typeof incident.type !== 'string') {
    errors.push('Missing incident type');
  }
  if (
    !incident.severity ||
    !['low', 'medium', 'high', 'critical'].includes(String(incident.severity))
  ) {
    errors.push('Invalid severity level');
  }
  if (!incident.description && !incident.title) {
    errors.push('Missing description');
  }

  if (errors.length > 0) {
    return {
      _tag: 'invalid',
      id: incident.id as number,
      errors,
    };
  }

  return {
    _tag: 'valid',
    id: incident.id as number,
    type: incident.type as string,
    severity: incident.severity as IncidentSeverity,
    description: (incident.description || incident.title) as string,
    status: (incident.status as IncidentStatus) || 'active',
    createdAt: (incident.createdAt as string) || new Date().toISOString(),
  };
}

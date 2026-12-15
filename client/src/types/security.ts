export type IncidentSeverity = 'low' | 'medium' | 'high' | 'critical';
export type IncidentStatus =
  | 'active'
  | 'investigating'
  | 'resolved'
  | 'false-positive'
  | 'closed';

export interface ValidIncident {
  _tag: 'valid';
  id: number;
  type: string;
  severity: IncidentSeverity;
  description: string;
  status: IncidentStatus;
  ipAddress?: string;
  userId?: number;
  userEmail?: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
  updatedAt?: string;
  resolvedAt?: string;
}

export interface InvalidIncident {
  _tag: 'invalid';
  id: number;
  errors: string[];
}

export type Incident = ValidIncident | InvalidIncident;

export interface SecurityDashboardData {
  stats: {
    totalIncidents: number;
    activeIncidents: number;
    resolvedIncidents: number;
    criticalIncidents: number;
    totalAuthLogs: number;
    failedLogins: number;
    blockedIPs: number;
    activeUsers: number;
  };
  threatLevel: {
    level: IncidentSeverity;
    score: number;
    description: string;
  };
  recentIncidents: Incident[];
  recentAlerts: Array<{
    id: number;
    message: string;
    severity: string;
    acknowledged: boolean;
    createdAt: string;
  }>;
}

export interface PaginatedResponse<T> {
  data: T[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPrevPage: boolean;
  };
}

export interface IncidentFilters {
  status?: IncidentStatus | 'all';
  severity?: IncidentSeverity | 'all';
  search?: string;
  page?: number;
  pageSize?: number;
}

export function getSeverityBadge(
  severity: IncidentSeverity
): 'destructive' | 'default' | 'secondary' {
  const severityMap = {
    critical: 'destructive',
    high: 'destructive',
    medium: 'default',
    low: 'secondary',
  } as const;
  return severityMap[severity];
}

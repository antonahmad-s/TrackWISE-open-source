import React, { useState, useMemo, useCallback, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { FixedSizeList, ListChildComponentProps } from 'react-window';
import AutoSizer from 'react-virtualized-auto-sizer';
import { api } from '@/lib/api';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import {
  AlertTriangle,
  Search,
  Filter,
  CheckCircle,
  XCircle,
  Download,
} from 'lucide-react';
import { useLocation } from 'wouter';
import { useToast } from '@/hooks/use-toast';

// Type-safe interfaces
type IncidentSeverity = 'low' | 'medium' | 'high' | 'critical';
type IncidentStatus =
  | 'active'
  | 'investigating'
  | 'resolved'
  | 'false-positive';

interface SecurityIncident {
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
  updatedAt: string;
  resolvedAt?: string;
}

interface IncidentFilters {
  status?: IncidentStatus | 'all';
  severity?: IncidentSeverity | 'all';
  limit?: number;
}

// Custom debounce hook
function useDebounce<T>(value: T, delay: number): T {
  const [debouncedValue, setDebouncedValue] = useState<T>(value);

  React.useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedValue(value);
    }, delay);

    return () => clearTimeout(handler);
  }, [value, delay]);

  return debouncedValue;
}

// Utility functions
function getSeverityBadge(
  severity: IncidentSeverity
): 'destructive' | 'default' | 'secondary' {
  switch (severity) {
    case 'critical':
    case 'high':
      return 'destructive';
    case 'medium':
      return 'default';
    case 'low':
    default:
      return 'secondary';
  }
}

function exportToCSV(incidents: SecurityIncident[]) {
  const headers = [
    'ID',
    'Type',
    'Severity',
    'Status',
    'IP Address',
    'User Email',
    'Created At',
  ];
  const rows = incidents.map((inc) => [
    inc.id,
    inc.type,
    inc.severity,
    inc.status,
    inc.ipAddress || '',
    inc.userEmail || '',
    new Date(inc.createdAt).toISOString(),
  ]);

  const csv = [headers, ...rows]
    .map((row) => row.map((cell) => `"${cell}"`).join(','))
    .join('\n');

  const blob = new Blob([csv], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `security-incidents-${new Date().toISOString()}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

// Memoized incident row component
const IncidentRow = React.memo(
  ({
    index,
    style,
    data,
  }: {
    index: number;
    style: React.CSSProperties;
    data: {
      incidents: SecurityIncident[];
      onUpdateStatus: (id: number, status: IncidentStatus) => void;
      navigate: (path: string) => void;
    };
  }) => {
    // Safe array access with bounds checking
    const incident =
      index >= 0 && index < data.incidents.length
        ? data.incidents[index]
        : null;
    const cardRef = useRef<HTMLDivElement>(null);

    if (!incident) return null;

    const handleKeyDown = (e: React.KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        data.navigate(`/admin/security/incidents/${incident.id}`);
      }
    };

    return (
      <div style={style} className="px-2">
        <div
          ref={cardRef}
          role="article"
          tabIndex={0}
          aria-labelledby={`incident-${incident.id}-title`}
          aria-describedby={`incident-${incident.id}-desc`}
          className="border rounded-lg p-4 mb-3 cursor-pointer hover:bg-accent focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 transition-colors"
          onClick={() =>
            data.navigate(`/admin/security/incidents/${incident.id}`)
          }
          onKeyDown={handleKeyDown}
        >
          <div className="flex items-start gap-4">
            <div className="flex-1 space-y-2">
              <div className="flex items-center gap-2">
                <Badge
                  variant={getSeverityBadge(incident.severity)}
                  role="status"
                  aria-label={`Severity: ${incident.severity}`}
                >
                  {incident.severity}
                </Badge>
                <h3
                  id={`incident-${incident.id}-title`}
                  className="font-semibold"
                >
                  {incident.type}
                </h3>
                {incident.status === 'resolved' && (
                  <CheckCircle
                    className="h-4 w-4 text-green-500"
                    aria-label="Status: Resolved"
                  />
                )}
                {incident.status === 'active' && (
                  <XCircle
                    className="h-4 w-4 text-red-500"
                    aria-label="Status: Active"
                  />
                )}
              </div>

              <p
                id={`incident-${incident.id}-desc`}
                className="text-sm text-muted-foreground"
              >
                {incident.description}
              </p>

              <div className="flex items-center gap-4 text-xs text-muted-foreground">
                <span aria-label={`Incident ID ${incident.id}`}>
                  ID: #{incident.id}
                </span>
                {incident.ipAddress && (
                  <span aria-label={`IP address ${incident.ipAddress}`}>
                    IP: {incident.ipAddress}
                  </span>
                )}
                {incident.userEmail && (
                  <span aria-label={`User email ${incident.userEmail}`}>
                    User: {incident.userEmail}
                  </span>
                )}
                <time dateTime={incident.createdAt}>
                  {new Date(incident.createdAt).toLocaleString()}
                </time>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <Badge variant="outline" role="status">
                {incident.status}
              </Badge>
              {incident.status === 'active' && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={(e) => {
                    e.stopPropagation();
                    data.onUpdateStatus(incident.id, 'investigating');
                  }}
                  aria-label={`Mark incident ${incident.id} as investigating`}
                  className="focus:ring-2 focus:ring-blue-500"
                >
                  Investigate
                </Button>
              )}
              {incident.status === 'investigating' && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={(e) => {
                    e.stopPropagation();
                    data.onUpdateStatus(incident.id, 'resolved');
                  }}
                  aria-label={`Mark incident ${incident.id} as resolved`}
                  className="focus:ring-2 focus:ring-blue-500"
                >
                  Mark Resolved
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  },
  (prevProps, nextProps) => {
    return (
      prevProps.data.incidents[prevProps.index]?.id ===
      nextProps.data.incidents[nextProps.index]?.id
    );
  }
);

// Loading skeleton
function IncidentsSkeleton() {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading incidents">
      {[1, 2, 3, 4, 5].map((i) => (
        <div key={i} className="border rounded-lg p-4 animate-pulse">
          <div className="flex items-start gap-4">
            <div className="flex-1 space-y-2">
              <div className="flex items-center gap-2">
                <div className="h-5 w-16 bg-gray-200 rounded"></div>
                <div className="h-5 w-48 bg-gray-200 rounded"></div>
              </div>
              <div className="h-4 w-full bg-gray-200 rounded"></div>
              <div className="h-4 w-3/4 bg-gray-200 rounded"></div>
              <div className="flex items-center gap-4">
                <div className="h-3 w-16 bg-gray-200 rounded"></div>
                <div className="h-3 w-32 bg-gray-200 rounded"></div>
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <div className="h-6 w-20 bg-gray-200 rounded"></div>
              <div className="h-8 w-24 bg-gray-200 rounded"></div>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

// Main component
export default function SecurityIncidents() {
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  // Filter state
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [severityFilter, setSeverityFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Debounce search
  const debouncedSearchQuery = useDebounce(searchQuery, 300);
  const isSearching = searchQuery !== debouncedSearchQuery;

  // Fetch incidents with React Query
  const {
    data: incidents = [],
    isLoading,
    error,
  } = useQuery({
    queryKey: ['incidents', statusFilter, severityFilter],
    queryFn: async ({ signal }) => {
      const params: IncidentFilters = {};
      if (statusFilter !== 'all')
        params.status = statusFilter as IncidentStatus;
      if (severityFilter !== 'all')
        params.severity = severityFilter as IncidentSeverity;
      params.limit = 500;

      const response = await api.getSecurityIncidents(params, { signal });
      if (!response.success) {
        throw new Error(
          Array.isArray(response.errors)
            ? response.errors.join(', ')
            : 'Failed to load incidents'
        );
      }
      return response.data;
    },
    staleTime: 30000,
    gcTime: 300000,
  });

  // Update status mutation with optimistic updates
  const updateStatusMutation = useMutation({
    mutationFn: ({ id, status }: { id: number; status: IncidentStatus }) =>
      api.updateSecurityIncident(id, { status }),

    onMutate: async ({ id, status }) => {
      await queryClient.cancelQueries({ queryKey: ['incidents'] });

      const previousIncidents = queryClient.getQueryData<SecurityIncident[]>([
        'incidents',
      ]);

      queryClient.setQueryData<SecurityIncident[]>(
        ['incidents', statusFilter, severityFilter],
        (old) => {
          if (!old) return old;
          return old.map((incident) =>
            incident.id === id ? { ...incident, status } : incident
          );
        }
      );

      toast({
        title: 'Updating Status',
        description: `Marking incident #${id} as ${status}...`,
      });

      return { previousIncidents };
    },

    onError: (error: Error & { status?: number }, variables, context) => {
      if (context?.previousIncidents) {
        queryClient.setQueryData(
          ['incidents', statusFilter, severityFilter],
          context.previousIncidents
        );
      }

      let errorMessage = 'An unexpected error occurred';
      if (error.message?.includes('Network')) {
        errorMessage = 'Unable to connect to server. Check your connection.';
      } else if (error.status === 403) {
        errorMessage = 'You do not have permission to update this incident.';
      }

      toast({
        title: 'Update Failed',
        description: errorMessage,
        variant: 'destructive',
      });
    },

    onSuccess: (data, variables) => {
      toast({
        title: 'Status Updated',
        description: `Incident #${variables.id} marked as ${variables.status}`,
      });
      queryClient.invalidateQueries({ queryKey: ['incidents'] });
    },
  });

  const handleUpdateStatus = useCallback(
    (id: number, status: IncidentStatus) => {
      updateStatusMutation.mutate({ id, status });
    },
    [updateStatusMutation]
  );

  // Filter incidents by search query
  const filteredIncidents = useMemo((): SecurityIncident[] => {
    if (!debouncedSearchQuery) return incidents;

    const search = debouncedSearchQuery.toLowerCase();
    return incidents.filter((incident: SecurityIncident) => {
      return (
        incident.type.toLowerCase().includes(search) ||
        incident.description.toLowerCase().includes(search) ||
        incident.ipAddress?.toLowerCase().includes(search) ||
        incident.userEmail?.toLowerCase().includes(search)
      );
    });
  }, [incidents, debouncedSearchQuery]);

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold flex items-center gap-2">
              <AlertTriangle className="h-8 w-8" aria-hidden="true" />
              Security Incidents
            </h1>
          </div>
        </div>
        <Card>
          <CardContent className="p-6">
            <div className="grid gap-4 md:grid-cols-3">
              <div className="h-10 bg-gray-200 rounded animate-pulse"></div>
              <div className="h-10 bg-gray-200 rounded animate-pulse"></div>
              <div className="h-10 bg-gray-200 rounded animate-pulse"></div>
            </div>
          </CardContent>
        </Card>
        <IncidentsSkeleton />
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <h1 className="text-3xl font-bold flex items-center gap-2">
            <AlertTriangle className="h-8 w-8" aria-hidden="true" />
            Security Incidents
          </h1>
        </div>
        <Alert variant="destructive">
          <AlertTriangle className="h-4 w-4" aria-hidden="true" />
          <AlertDescription>{(error as Error).message}</AlertDescription>
        </Alert>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-2">
            <AlertTriangle className="h-8 w-8" aria-hidden="true" />
            Security Incidents
          </h1>
          <p className="text-muted-foreground mt-1">
            Review and manage security incidents
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            onClick={() => exportToCSV(filteredIncidents)}
            variant="outline"
            size="sm"
          >
            <Download className="h-4 w-4 mr-2" aria-hidden="true" />
            Export CSV
          </Button>
          <Button onClick={() => navigate('/admin/security')} variant="outline">
            Back to Dashboard
          </Button>
        </div>
      </div>

      {/* Filters */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <Filter className="h-5 w-5" aria-hidden="true" />
            Filters
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-3">
            <div className="space-y-2">
              <label htmlFor="search-input" className="text-sm font-medium">
                Search
              </label>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  id="search-input"
                  placeholder="Search incidents..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-9"
                  aria-label="Search security incidents"
                  aria-describedby={isSearching ? 'search-status' : undefined}
                />
                {isSearching && (
                  <div
                    className="absolute right-3 top-1/2 transform -translate-y-1/2"
                    role="status"
                    aria-live="polite"
                    id="search-status"
                  >
                    <span className="animate-spin h-4 w-4 border-2 border-primary border-t-transparent rounded-full inline-block" />
                    <span className="sr-only">Searching...</span>
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-2">
              <label htmlFor="status-filter" className="text-sm font-medium">
                Status
              </label>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger id="status-filter">
                  <SelectValue placeholder="Select status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Statuses</SelectItem>
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="investigating">Investigating</SelectItem>
                  <SelectItem value="resolved">Resolved</SelectItem>
                  <SelectItem value="false-positive">False Positive</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <label htmlFor="severity-filter" className="text-sm font-medium">
                Severity
              </label>
              <Select value={severityFilter} onValueChange={setSeverityFilter}>
                <SelectTrigger id="severity-filter">
                  <SelectValue placeholder="Select severity" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Severities</SelectItem>
                  <SelectItem value="critical">Critical</SelectItem>
                  <SelectItem value="high">High</SelectItem>
                  <SelectItem value="medium">Medium</SelectItem>
                  <SelectItem value="low">Low</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Results count */}
      <div
        className="text-sm text-muted-foreground"
        role="status"
        aria-live="polite"
      >
        Showing {filteredIncidents.length} of {incidents.length} incidents
      </div>

      {/* Incidents List */}
      {filteredIncidents.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center">
            <AlertTriangle className="h-12 w-12 mx-auto text-muted-foreground mb-3" />
            <p className="text-muted-foreground">No incidents found</p>
          </CardContent>
        </Card>
      ) : (
        <div
          className="h-[calc(100vh-420px)] border rounded-lg"
          role="list"
          aria-label="Security incidents"
        >
          <AutoSizer>
            {({ height, width }: { height: number; width: number }) => (
              <FixedSizeList
                height={height}
                itemCount={filteredIncidents.length}
                itemSize={180}
                width={width}
                itemData={{
                  incidents: filteredIncidents,
                  onUpdateStatus: handleUpdateStatus,
                  navigate,
                }}
                overscanCount={5}
              >
                {IncidentRow}
              </FixedSizeList>
            )}
          </AutoSizer>
        </div>
      )}
    </div>
  );
}

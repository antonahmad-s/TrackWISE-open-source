import { useState, useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useLocation } from 'wouter';
import { Plus, Loader2, Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { useToast } from '@/hooks/use-toast';
import { BugTable } from '@/components/BugTable';
import { BulkActions } from '@/components/BulkActions';
import {
  AdvancedFilters,
  AdvancedFilterState,
} from '@/components/AdvancedFilters';
import { api } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import {
  normalizeStatusValue,
  normalizePriorityValue,
  normalizeSeverityValue,
  normalizeServiceValue,
  sanitizeEnvironmentOption,
  uniqueValues,
} from '@shared/normalizers';
import { formatDateTime, parseAPIDate } from '@/lib/date';

const DEFAULT_FILTERS: AdvancedFilterState = {
  search: '',
  status: [],
  priority: [],
  severity: [],
  environment: [],
  service: [],
  serviceType: [],
  assigneeId: [],
  reporterId: [],
  projectName: [],
  tags: [],
  dateFrom: undefined,
  dateTo: undefined,
  myBugsOnly: false,
};

const sanitizeFilterArray = (
  values: string[],
  normalizer: (value: unknown) => string | null
): string[] => uniqueValues(values.map((value) => normalizer(value)));

const sanitizeStringArray = (values: string[]): string[] =>
  uniqueValues(values.map((value) => (value ? value.trim() : null)));

const sanitizeFilters = (
  state: AdvancedFilterState,
  validCustomParams?: string[]
): AdvancedFilterState => {
  const normalized: AdvancedFilterState = {
    ...state,
    search: state.search?.trim() || '',
    status: sanitizeFilterArray(state.status || [], normalizeStatusValue),
    priority: sanitizeFilterArray(state.priority || [], normalizePriorityValue),
    severity: sanitizeFilterArray(state.severity || [], normalizeSeverityValue),
    environment: sanitizeFilterArray(
      state.environment || [],
      sanitizeEnvironmentOption
    ),
    service: sanitizeFilterArray(state.service || [], normalizeServiceValue),
    serviceType: sanitizeStringArray(state.serviceType || []),
    assigneeId: sanitizeStringArray(state.assigneeId || []),
    reporterId: sanitizeStringArray(state.reporterId || []),
    projectName: sanitizeStringArray(state.projectName || []),
    tags: sanitizeStringArray(state.tags || []),
    myBugsOnly: Boolean(state.myBugsOnly),
    dateFrom:
      state.dateFrom instanceof Date && !isNaN(state.dateFrom.getTime())
        ? state.dateFrom
        : undefined,
    dateTo:
      state.dateTo instanceof Date && !isNaN(state.dateTo.getTime())
        ? state.dateTo
        : undefined,
  };

  // Preserve custom parameter filters, but only if they are valid
  Object.keys(state).forEach((key) => {
    if (!(key in normalized)) {
      // If validCustomParams is provided, only preserve valid custom params
      if (!validCustomParams || validCustomParams.includes(key)) {
        normalized[key] = state[key];
      }
      // Otherwise, skip invalid custom parameters
    }
  });

  return normalized;
};

export default function BugList() {
  const { user: _user } = useAuth();
  const { toast } = useToast();
  const [location, _setLocation] = useLocation();
  const [filters, setFilters] = useState<AdvancedFilterState>(DEFAULT_FILTERS);
  const [selectedBugs, setSelectedBugs] = useState<string[]>([]);
  const isInitialized = useRef(false);
  const previousFiltersRef = useRef<string>('');
  const isUpdatingFromUser = useRef(false);

  // Helper to get display ID - prioritize sheetRowId from sheet imports
  const getBugDisplayId = (bug: any): string => {
    const customFields = bug.customFields || {};
    const sheetRowId = customFields.sheetRowId || customFields.sheet_row_id;

    if (sheetRowId) {
      return String(sheetRowId);
    }

    return String(bug.bugNumber);
  };

  const handleFilterChange = (nextFilters: AdvancedFilterState) => {
    // Get valid custom parameter field names
    const validCustomParamFields = customParameters.map((p: any) => p.field);
    const sanitized = sanitizeFilters(nextFilters, validCustomParamFields);
    setFilters(sanitized);
  };

  // Fetch parameters for custom fields with auto-refresh
  const { data: parametersData } = useQuery({
    queryKey: ['bug-parameters'],
    queryFn: () => api.getParameters(),
    staleTime: 0,
    refetchOnMount: true,
    refetchOnWindowFocus: true,
  });

  const customParameters = (parametersData?.data || []).filter((p: any) => {
    const isActive = p.isActive === 1 || p.isActive === true;
    const isSystem = p.isSystemField === 1 || p.isSystemField === true;
    return isActive && !isSystem;
  });

  // Helper function to parse URL parameters
  const parseUrlToFilters = (searchParams: string): AdvancedFilterState => {
    const params = new URLSearchParams(searchParams);
    const urlFilters: Partial<AdvancedFilterState> = {};

    // Parse array filters
    if (params.has('status'))
      urlFilters.status = params.get('status')!.split(',');
    if (params.has('priority'))
      urlFilters.priority = params.get('priority')!.split(',');
    if (params.has('severity'))
      urlFilters.severity = params.get('severity')!.split(',');
    if (params.has('environment'))
      urlFilters.environment = params.get('environment')!.split(',');
    // ✅ FIX: Service and ServiceType from AdvancedBugFilters are strings, convert to array
    if (params.has('service')) {
      const serviceValue = params.get('service')!;
      urlFilters.service = serviceValue.split(',');
    }
    if (params.has('serviceType')) {
      const serviceTypeValue = params.get('serviceType')!;
      urlFilters.serviceType = serviceTypeValue.split(',');
    }
    if (params.has('assigneeId'))
      urlFilters.assigneeId = params.get('assigneeId')!.split(',');
    if (params.has('reporterId'))
      urlFilters.reporterId = params.get('reporterId')!.split(',');
    if (params.has('projectName'))
      urlFilters.projectName = params.get('projectName')!.split(',');

    // Parse string filters
    if (params.has('search')) urlFilters.search = params.get('search')!;

    // Parse boolean filters
    if (params.has('myBugsOnly'))
      urlFilters.myBugsOnly = params.get('myBugsOnly') === 'true';

    // Parse date filters
    if (params.has('dateFrom'))
      urlFilters.dateFrom = new Date(params.get('dateFrom')!);
    if (params.has('dateTo'))
      urlFilters.dateTo = new Date(params.get('dateTo')!);

    // Parse custom parameter filters (only if customParameters loaded)
    if (customParameters && customParameters.length > 0) {
      customParameters.forEach((param: any) => {
        if (params.has(param.field)) {
          urlFilters[param.field] = params.get(param.field)!.split(',');
        }
      });
    }

    // Get valid custom parameter field names for sanitization
    const validCustomParamFields =
      customParameters?.map((p: any) => p.field) || [];
    return sanitizeFilters(
      { ...DEFAULT_FILTERS, ...urlFilters },
      validCustomParamFields
    );
  };

  // Parse URL parameters on mount
  useEffect(() => {
    if (isInitialized.current) {
      return;
    }

    const parsedFilters = parseUrlToFilters(window.location.search);
    setFilters(parsedFilters);
    previousFiltersRef.current = JSON.stringify(parsedFilters);
    isInitialized.current = true;
  }, [customParameters]);

  // Clean up filters when custom parameters change (e.g., parameter deleted)
  useEffect(() => {
    if (!isInitialized.current) {
      return;
    }

    // Get valid custom parameter field names
    const validCustomParamFields =
      customParameters?.map((p: any) => p.field) || [];

    // Check if current filters have invalid custom parameters
    const hasInvalidParams = Object.keys(filters).some((key) => {
      // Skip built-in fields
      if (key in DEFAULT_FILTERS) return false;
      // Check if this custom field is still valid
      return !validCustomParamFields.includes(key);
    });

    // If there are invalid params, clean up the filter state
    if (hasInvalidParams) {
      const cleanedFilters = sanitizeFilters(filters, validCustomParamFields);
      setFilters(cleanedFilters);
    }
  }, [customParameters, filters]);

  // Listen for URL changes from external navigation (e.g., sidebar links)
  useEffect(() => {
    if (!isInitialized.current) {
      return;
    }

    const handleLocationChange = () => {
      // Skip if we're updating from user filter interaction
      if (isUpdatingFromUser.current) {
        isUpdatingFromUser.current = false;
        return;
      }

      const currentUrl = window.location.search;
      const parsedFilters = parseUrlToFilters(currentUrl);
      const newFiltersString = JSON.stringify(parsedFilters);

      // Only update if filters actually changed
      if (newFiltersString !== previousFiltersRef.current) {
        setFilters(parsedFilters);
        previousFiltersRef.current = newFiltersString;
      }
    };

    // Listen to popstate (browser back/forward)
    window.addEventListener('popstate', handleLocationChange);

    // Also check location on interval for wouter navigation
    const intervalId = setInterval(() => {
      if (location !== window.location.pathname + window.location.search) {
        handleLocationChange();
      }
    }, 100);

    return () => {
      window.removeEventListener('popstate', handleLocationChange);
      clearInterval(intervalId);
    };
  }, [location, customParameters]);

  // Update URL when filters change (but not on initial mount)
  useEffect(() => {
    if (!isInitialized.current) {
      return;
    }

    // Check if filters actually changed
    const currentFiltersString = JSON.stringify(filters);
    if (currentFiltersString === previousFiltersRef.current) {
      return;
    }
    previousFiltersRef.current = currentFiltersString;

    // Mark that this update is from user interaction
    isUpdatingFromUser.current = true;

    const params = new URLSearchParams();

    // Add array filters
    if (filters.status.length > 0)
      params.set('status', filters.status.join(','));
    if (filters.priority.length > 0)
      params.set('priority', filters.priority.join(','));
    if (filters.severity.length > 0)
      params.set('severity', filters.severity.join(','));
    if (filters.environment.length > 0)
      params.set('environment', filters.environment.join(','));
    if (filters.service.length > 0)
      params.set('service', filters.service.join(','));
    if (filters.serviceType.length > 0)
      params.set('serviceType', filters.serviceType.join(','));
    if (filters.assigneeId.length > 0)
      params.set('assigneeId', filters.assigneeId.join(','));
    if (filters.reporterId.length > 0)
      params.set('reporterId', filters.reporterId.join(','));
    if (filters.projectName.length > 0)
      params.set('projectName', filters.projectName.join(','));

    // Add string filters
    if (filters.search) params.set('search', filters.search);

    // Add boolean filters
    if (filters.myBugsOnly) params.set('myBugsOnly', 'true');

    // Add date filters
    if (filters.dateFrom)
      params.set('dateFrom', filters.dateFrom.toISOString());
    if (filters.dateTo) params.set('dateTo', filters.dateTo.toISOString());

    // Add custom parameter filters
    if (customParameters && customParameters.length > 0) {
      customParameters.forEach((param: any) => {
        const filterValue = filters[param.field];
        if (
          filterValue &&
          Array.isArray(filterValue) &&
          filterValue.length > 0
        ) {
          params.set(param.field, filterValue.join(','));
        }
      });
    }

    const queryString = params.toString();
    const newUrl = queryString ? `/bugs?${queryString}` : '/bugs';

    // Update URL without causing re-render
    window.history.replaceState(null, '', newUrl);
  }, [filters, customParameters]);

  // Convert AdvancedFilterState to API filter format
  const apiFilters: any = {
    search: filters.search || undefined,
    status: filters.status.length > 0 ? filters.status.join(',') : undefined,
    priority:
      filters.priority.length > 0 ? filters.priority.join(',') : undefined,
    severity:
      filters.severity.length > 0 ? filters.severity.join(',') : undefined,
    environment:
      filters.environment.length > 0
        ? filters.environment.join(',')
        : undefined,
    // ✅ FIX: Handle both array and string for service
    service: Array.isArray(filters.service)
      ? filters.service.length > 0
        ? filters.service.join(',')
        : undefined
      : filters.service || undefined,
    // ✅ FIX: Handle both array and string for serviceType
    serviceType: Array.isArray(filters.serviceType)
      ? filters.serviceType.length > 0
        ? filters.serviceType.join(',')
        : undefined
      : filters.serviceType || undefined,
    assigneeId:
      filters.assigneeId.length > 0 ? filters.assigneeId[0] : undefined,
    reporterId:
      filters.reporterId.length > 0 ? filters.reporterId[0] : undefined,
    projectName:
      filters.projectName.length > 0
        ? filters.projectName.join(',')
        : undefined,
    dateFrom: filters.dateFrom?.toISOString() || undefined,
    dateTo: filters.dateTo?.toISOString() || undefined,
    myBugsOnly: filters.myBugsOnly || undefined,
  };

  // Add custom parameter filters to apiFilters (only if customParameters loaded)
  if (customParameters && customParameters.length > 0) {
    customParameters.forEach((param: any) => {
      const filterValue = filters[param.field];
      if (filterValue && Array.isArray(filterValue) && filterValue.length > 0) {
        apiFilters[param.field] = filterValue.join(',');
      }
    });
  }

  // Fetch bugs with filters
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['bugs', apiFilters],
    queryFn: () => api.getBugs(apiFilters),
    staleTime: 30000, // 30 seconds
  });

  const bugs = data?.data || [];

  const handleExport = () => {
    if (bugs.length === 0) {
      toast({
        title: 'No Data to Export',
        description: 'There are no bugs matching your current filters.',
        variant: 'destructive',
      });
      return;
    }

    try {
      // Show loading toast
      toast({
        title: 'Preparing Export...',
        description: 'Generating CSV file with bug data.',
      });

      // Prepare CSV data
      const headers = [
        'Bug Number',
        'Title',
        'Status',
        'Priority',
        'Severity',
        'Environment',
        'Service',
        'Project',
        'Assignee',
        'Reporter',
        'Created At',
        'Updated At',
      ];

      const rows = bugs.map((bug: any) => [
        `BUG-${getBugDisplayId(bug)}`,
        bug.title,
        bug.status,
        bug.priority,
        bug.severity,
        bug.environment,
        bug.service,
        bug.projectName,
        bug.assignee?.fullName || bug.assignee?.username || 'Unassigned',
        bug.reporter?.fullName || bug.reporter?.username || 'Unknown',
        formatDateTime(parseAPIDate(bug.createdAt)),
        formatDateTime(parseAPIDate(bug.updatedAt)),
      ]);

      // Convert to CSV string
      const csvContent = [
        headers.join(','),
        ...rows.map((row) =>
          row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')
        ),
      ].join('\n');

      // Download CSV file
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const link = document.createElement('a');
      const url = URL.createObjectURL(blob);
      const fileName = `bugs-export-${
        new Date().toISOString().split('T')[0]
      }.csv`;

      link.setAttribute('href', url);
      link.setAttribute('download', fileName);
      link.style.visibility = 'hidden';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      // Show success toast
      toast({
        title: 'Export Successful! 📥',
        description: `Downloaded ${bugs.length} bugs as ${fileName}`,
      });
    } catch (_error) {
      toast({
        title: 'Export Failed',
        description: 'Failed to export bug data. Please try again.',
        variant: 'destructive',
      });
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">All Bugs</h1>
          <p className="text-muted-foreground">
            Track and manage bug reports across all projects
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            onClick={handleExport}
            data-testid="button-export"
          >
            <Download className="h-4 w-4 mr-2" />
            Export
          </Button>
          <Link href="/bugs/new">
            <Button className="gap-2" data-testid="button-new-bug">
              <Plus className="h-4 w-4" />
              New Bug
            </Button>
          </Link>
        </div>
      </div>

      {/* Filters */}
      <AdvancedFilters filters={filters} onFilterChange={handleFilterChange} />

      {/* Bulk Actions Bar */}
      <BulkActions
        selectedBugs={selectedBugs}
        onClearSelection={() => setSelectedBugs([])}
        onActionComplete={() => {
          setSelectedBugs([]);
          refetch();
        }}
      />

      {/* Results Count */}
      {!isLoading && (
        <div className="text-sm text-muted-foreground">
          Found {bugs.length} bug{bugs.length !== 1 ? 's' : ''}
        </div>
      )}

      {/* Loading State */}
      {isLoading && (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      )}

      {/* Error State */}
      {error && (
        <Alert variant="destructive">
          <AlertDescription>
            Failed to load bugs. Please try again.
          </AlertDescription>
        </Alert>
      )}

      {/* Bugs Table */}
      {!isLoading && !error && (
        <>
          {bugs.length === 0 ? (
            <Alert>
              <AlertDescription>
                No bugs found matching your filters.
              </AlertDescription>
            </Alert>
          ) : (
            <BugTable
              bugs={bugs}
              onRefresh={refetch}
              selectable={true}
              selectedBugs={selectedBugs}
              onSelectionChange={setSelectedBugs}
            />
          )}
        </>
      )}
    </div>
  );
}

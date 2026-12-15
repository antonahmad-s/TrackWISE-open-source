/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unused-vars, security/detect-object-injection */
import { useState, useMemo, useDeferredValue } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, type BugWithRelations } from '@/lib/api';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Download,
  FileText,
  TrendingUp,
  Users,
  Calendar as CalendarIcon,
  Filter,
  RotateCcw,
  ShieldOff,
  BarChart3,
  PieChartIcon,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
  LineChart,
  Line,
} from 'recharts';
import { format, differenceInDays } from 'date-fns';
import type { Bug, User } from '@shared/schema';
import { useAuth } from '@/contexts/AuthContext';
import { canExportData, canViewReports } from '@/lib/permissions';
import { parseAPIDate } from '@/lib/date';
import { Link } from 'wouter';
import CalendarView from '@/components/CalendarView';
import {
  formatEnvironmentLabel,
  formatStatusLabel,
  normalizeStatusValue,
  normalizePriorityValue,
  normalizeSeverityValue,
  uniqueValues,
} from '@shared/normalizers';
import { normalizeParameterValue } from '@shared/parameter-utils';
import {
  AdvancedFilters,
  AdvancedFilterState,
  DEFAULT_FILTERS,
} from '@/components/AdvancedFilters';

const COLORS = [
  'hsl(var(--chart-1))', // Blue (primary)
  'hsl(var(--chart-2))', // Teal
  'hsl(var(--chart-3))', // Green
  'hsl(var(--chart-4))', // Purple
  'hsl(var(--chart-5))', // Amber
  'hsl(221, 83%, 53%)', // Royal Blue
  'hsl(348, 83%, 47%)', // Crimson
  'hsl(162, 73%, 46%)', // Turquoise
  'hsl(271, 76%, 53%)', // Deep Purple
  'hsl(24, 100%, 50%)', // Orange
  'hsl(142, 71%, 45%)', // Emerald
  'hsl(338, 82%, 52%)', // Pink
  'hsl(199, 89%, 48%)', // Sky Blue
  'hsl(262, 52%, 47%)', // Violet
  'hsl(45, 93%, 47%)', // Gold
  'hsl(120, 61%, 34%)', // Forest Green
  'hsl(4, 90%, 58%)', // Red
  'hsl(280, 67%, 55%)', // Magenta
  'hsl(32, 95%, 44%)', // Dark Orange
  'hsl(189, 75%, 45%)', // Cyan
  'hsl(340, 75%, 55%)', // Rose
  'hsl(150, 60%, 40%)', // Sea Green
  'hsl(270, 50%, 40%)', // Indigo
  'hsl(39, 100%, 57%)', // Yellow Orange
];

/**
 * Deduplicate array values case-insensitively
 * Keeps first occurrence of each unique value (case-insensitive)
 */
const dedupeCaseInsensitive = (values: string[]): string[] => {
  const seen = new Set<string>();
  const result: string[] = [];

  values.forEach((val) => {
    if (!val || typeof val !== 'string') return;

    const key = val.toLowerCase().trim();
    if (!seen.has(key) && key.length > 0) {
      seen.add(key);
      result.push(val); // Keep original casing of first occurrence
    }
  });

  return result;
};

// Using AdvancedFilterState from AdvancedFilters component for consistency
type ReportFilters = AdvancedFilterState;

const extractOptionValues = (
  options: Array<string | { label: string; value: string }> | undefined
): string[] =>
  uniqueValues(
    (options ?? []).map((option) => {
      if (typeof option === 'string') {
        const trimmed = option.trim();
        return trimmed.length > 0 ? trimmed : null; // Filter empty strings
      }
      if (option && typeof option === 'object') {
        const value =
          typeof option.value === 'string'
            ? option.value.trim()
            : typeof option.label === 'string'
              ? option.label.trim()
              : '';
        return value || null;
      }
      return null;
    })
  );

/**
 * Normalize filter value with case-insensitive matching
 * For status, use the hardcoded normalizer because the workflow is fixed
 * For other fields, use dynamic parameter normalization
 */
const normalizeFilterValue = (
  key: keyof ReportFilters,
  value: string,
  validOptions: string[] = []
): string => {
  // ✅ FIX: Better validation
  if (!value || typeof value !== 'string') {
    console.warn(`[Reports] Invalid value for key "${key}":`, value);
    return '';
  }

  // Always trim first
  const trimmed = value.trim();
  if (!trimmed) {
    console.warn(`[Reports] Empty value after trim for key "${key}"`);
    return '';
  }

  // For status, use the hardcoded normalizer (workflow is fixed)
  if (key === 'status') {
    const normalized = normalizeStatusValue(trimmed);
    if (!normalized) {
      console.warn(
        `[Reports] Failed to normalize status: "${trimmed}", falling back to lowercase`
      );
      return trimmed.toLowerCase();
    }
    return normalized;
  }

  // For priority, severity, use hardcoded normalizers for consistency
  if (key === 'priority') {
    const normalized = normalizePriorityValue(trimmed);
    if (!normalized) {
      console.warn(
        `[Reports] Failed to normalize priority: "${trimmed}", falling back to lowercase`
      );
      return trimmed.toLowerCase();
    }
    return normalized;
  }

  if (key === 'severity') {
    const normalized = normalizeSeverityValue(trimmed);
    if (!normalized) {
      console.warn(
        `[Reports] Failed to normalize severity: "${trimmed}", falling back to lowercase`
      );
      return trimmed.toLowerCase();
    }
    return normalized;
  }

  // For all other fields (environment, service, serviceType, projectName, etc.)
  // Use dynamic parameter normalization with valid options
  const normalized = normalizeParameterValue(trimmed, validOptions);
  if (!normalized) {
    console.warn(
      `[Reports] Failed to normalize ${key}: "${trimmed}", valid options:`,
      validOptions,
      'falling back to lowercase'
    );
    return trimmed.toLowerCase();
  }
  return normalized;
};

const parseCustomFields = (customFields: unknown): Record<string, unknown> => {
  if (!customFields) return {};
  if (typeof customFields === 'string') {
    try {
      return JSON.parse(customFields);
    } catch (error) {
      console.warn('[Reports] Failed to parse customFields string', error);
      return {};
    }
  }
  if (typeof customFields === 'object' && !Array.isArray(customFields)) {
    return customFields as Record<string, unknown>;
  }
  return {};
};

const pickCanonicalValue = (value: unknown, options: string[] = []): string => {
  if (value === undefined || value === null) return '';
  const stringValue = typeof value === 'string' ? value : String(value);
  const trimmed = stringValue.trim();
  if (!trimmed) return '';

  const match = options.find(
    (opt) =>
      typeof opt === 'string' && opt.toLowerCase() === trimmed.toLowerCase()
  );
  return match || trimmed;
};

const getBugValueForParam = (
  bug: Record<string, any>,
  param: Record<string, any>,
  parsedCustomFields: Record<string, unknown>
) => {
  const fromCustom = parsedCustomFields[param.field];
  if (fromCustom !== undefined && fromCustom !== null && fromCustom !== '') {
    return fromCustom;
  }
  return bug?.[param.field];
};

const INITIAL_REPORT_FILTERS: ReportFilters = DEFAULT_FILTERS;

export default function Reports() {
  const { user } = useAuth();
  const canAccessReports = canViewReports(user);
  const allowExport = canExportData(user);

  // Helper to get display ID - prioritize sheetRowId from sheet imports
  const getBugDisplayId = (bug: any): string => {
    const customFields = bug.customFields || {};
    const sheetRowId = customFields.sheetRowId || customFields.sheet_row_id;

    if (sheetRowId) {
      return String(sheetRowId);
    }

    return String(bug.bugNumber);
  };

  const [filters, setFilters] = useState<ReportFilters>(INITIAL_REPORT_FILTERS);

  // Defer filter state to prevent blocking UI updates during expensive filtering
  // This allows the UI to update immediately while expensive filtering is deferred
  const deferredFilters = useDeferredValue(filters);

  // Chart type preferences for custom parameters (default: 'bar')
  const [chartTypes, setChartTypes] = useState<Record<string, 'bar' | 'pie'>>({
    status: 'pie',
    priority: 'bar',
    severity: 'bar',
    environment: 'pie',
    service: 'pie',
  });

  // Toggle chart type for a specific parameter
  const toggleChartType = (paramField: string) => {
    setChartTypes((prev) => {
      const currentType = prev[paramField] || 'pie'; // Handle undefined with default
      return {
        ...prev,
        [paramField]: currentType === 'pie' ? 'bar' : 'pie',
      };
    });
  };

  // Correlation analysis state
  const [correlationParam1, setCorrelationParam1] = useState<string>('');
  const [correlationParam2, setCorrelationParam2] = useState<string>('');
  const [stackMode, setStackMode] = useState<'stacked' | 'grouped'>('stacked');

  // Fetch all bugs (set high limit to get all bugs for reports, max 100 per request)
  // Note: Backend has pagination with default limit 20, we need to override it
  const { data: bugsResponse, isLoading: bugsLoading } = useQuery<
    BugWithRelations[]
  >({
    queryKey: ['/api/bugs', { limit: 1000 }], // Request up to 1000 bugs for reports
    queryFn: async () => {
      const response = await api.getBugs({ limit: 1000 }); // Override default pagination
      if (!response.success) {
        throw new Error(response.message || 'Failed to fetch bugs');
      }
      return response.data || [];
    },
    enabled: canAccessReports,
  });

  // Fetch all users
  const { data: usersResponse, isLoading: usersLoading } = useQuery<User[]>({
    queryKey: ['/api/users'],
    queryFn: async () => {
      const response = await api.getUsers();
      if (!response.success) {
        throw new Error(response.message || 'Failed to fetch users');
      }
      return response.data || [];
    },
    enabled: canAccessReports,
  });

  // Fetch custom parameters with caching for better performance
  const { data: parametersData } = useQuery({
    queryKey: ['bug-parameters'],
    queryFn: () => api.getParameters(), // Use api.getParameters() instead
    enabled: canAccessReports,
    staleTime: 5 * 60 * 1000, // Cache for 5 minutes (improved performance)
    refetchOnMount: false, // Use cache
    refetchOnWindowFocus: false, // Use cache
  });

  const bugs = useMemo(() => {
    if (!bugsResponse || !Array.isArray(bugsResponse)) return [];
    return bugsResponse;
  }, [bugsResponse]);

  // Handle both array and object response formats
  const users = useMemo(() => {
    if (!usersResponse || !Array.isArray(usersResponse)) return [];
    return usersResponse;
  }, [usersResponse]);

  // Filter custom parameters for filters and charts
  // Include ALL active parameters that don't have dedicated built-in filter controls
  // This includes both system fields (like 'browser') and custom fields (like 'serviceType')
  const customParameters = useMemo(() => {
    if (!parametersData?.data) return [];

    try {
      // List of fields that already have dedicated filter controls in the UI
      // These fields have hardcoded filter sections, so we exclude them from dynamic rendering
      // Use exact match (case-insensitive) to allow similar field names like 'statusQa', 'statusDev', etc.
      const builtInFilterFields = [
        'status',
        'priority',
        'severity',
        'environment',
        'service',
        'projectName',
        'assigneeId',
        'reporterId',
        // ⚠️ REMOVED 'browser' - it should appear in custom parameters
      ];

      // Normalize built-in fields to lowercase for comparison
      const builtInFieldsLower = builtInFilterFields.map((f) =>
        f.toLowerCase()
      );

      const filtered = parametersData.data
        .filter((p: any) => {
          if (!p || typeof p !== 'object') return false;

          const isActive = p.isActive === 1 || p.isActive === true;
          const fieldLower = (p.field || '').toLowerCase();

          // Only exclude if field name EXACTLY matches built-in fields (case-insensitive)
          // This allows custom fields like 'statusQa', 'statusDev' to appear
          const isBuiltIn = builtInFieldsLower.includes(fieldLower);

          return isActive && !isBuiltIn;
        })
        .map((p: any) => {
          // ✅ FIX: Deduplicate options case-insensitively
          if (p.options && Array.isArray(p.options)) {
            const deduped = dedupeCaseInsensitive(
              p.options
                .map((opt: any) =>
                  typeof opt === 'string'
                    ? opt.trim()
                    : typeof opt === 'object' && opt.value
                      ? opt.value.trim()
                      : typeof opt === 'object' && opt.label
                        ? opt.label.trim()
                        : ''
                )
                .filter(Boolean)
            );
            return { ...p, options: deduped };
          }
          return p;
        })
        .sort((a: any, b: any) => (a.order || 0) - (b.order || 0));

      return filtered;
    } catch (error) {
      console.error('[Reports] Error processing customParameters:', error);
      return [];
    }
  }, [parametersData]);

  // Extract unique values from bugs for dynamic filters
  const uniqueEnvironments = useMemo(() => {
    return bugs
      .map((bug: any) => bug.environment)
      .filter((value, index, self) => value && self.indexOf(value) === index)
      .sort();
  }, [bugs]);

  // Get environment options from custom parameters
  const environmentOptions = useMemo(() => {
    const envParam = parametersData?.data?.find(
      (p: any) => p.field === 'environment'
    );
    return extractOptionValues(envParam?.options as any);
  }, [parametersData]);

  // Get service options from parameters
  const serviceOptions = useMemo(() => {
    const serviceParam = parametersData?.data?.find(
      (p: any) => p.field === 'service'
    );
    return extractOptionValues(serviceParam?.options as any).filter(Boolean);
  }, [parametersData]);

  // Get project options from parameters
  const projectOptions = useMemo(() => {
    const projectParam = parametersData?.data?.find(
      (p: any) => p.field === 'projectName'
    );
    return extractOptionValues(projectParam?.options as any);
  }, [parametersData]);

  // Get options from parameters for status, priority, severity
  const statusOptions = useMemo(() => {
    const statusParam = parametersData?.data?.find(
      (p: any) => p.field === 'status'
    );
    const options = extractOptionValues(statusParam?.options as any);
    return options.length > 0
      ? options
      : [
          'Open',
          'Feedback',
          'Testing',
          'Dev Done',
          'Need Discussion',
          'Reject',
          'In Progress',
          'Improvement',
          'Duplicate',
          "Can't Reproduce",
          "Won't Fix",
          'Done',
        ];
  }, [parametersData]);

  const priorityOptions = useMemo(() => {
    const priorityParam = parametersData?.data?.find(
      (p: any) => p.field === 'priority'
    );
    const options = extractOptionValues(priorityParam?.options as any);
    return options.length > 0 ? options : ['critical', 'high', 'medium', 'low'];
  }, [parametersData]);

  const severityOptions = useMemo(() => {
    const severityParam = parametersData?.data?.find(
      (p: any) => p.field === 'severity'
    );
    const options = extractOptionValues(severityParam?.options as any);
    return options.length > 0
      ? options
      : ['critical', 'major', 'minor', 'trivial'];
  }, [parametersData]);

  // Filter bugs based on selected filters
  // Using deferredFilters to prevent blocking UI updates during expensive filtering
  const filteredBugs = useMemo(() => {
    return bugs.filter((bug) => {
      // Filter by status
      if (deferredFilters.status.length > 0) {
        const normalizedBugStatus = normalizeFilterValue(
          'status',
          bug.status || '',
          statusOptions
        );
        if (
          !normalizedBugStatus ||
          !deferredFilters.status.includes(normalizedBugStatus)
        ) {
          return false;
        }
      }

      // Filter by priority
      if (deferredFilters.priority.length > 0) {
        const normalizedBugPriority = normalizeFilterValue(
          'priority',
          bug.priority || '',
          priorityOptions
        );
        if (
          !normalizedBugPriority ||
          !deferredFilters.priority.includes(normalizedBugPriority)
        ) {
          return false;
        }
      }

      // Filter by severity
      if (deferredFilters.severity.length > 0) {
        const normalizedBugSeverity = normalizeFilterValue(
          'severity',
          bug.severity || '',
          severityOptions
        );
        if (
          !normalizedBugSeverity ||
          !deferredFilters.severity.includes(normalizedBugSeverity)
        ) {
          return false;
        }
      }

      // Filter by environment
      if (deferredFilters.environment.length > 0) {
        const normalizedBugEnvironment = normalizeFilterValue(
          'environment',
          bug.environment || '',
          environmentOptions
        );
        if (
          !normalizedBugEnvironment ||
          !deferredFilters.environment.includes(normalizedBugEnvironment)
        ) {
          return false;
        }
      }

      // Filter by service
      if (deferredFilters.service.length > 0) {
        const normalizedBugService = normalizeFilterValue(
          'service',
          bug.service || '',
          serviceOptions
        );
        if (
          !normalizedBugService ||
          !deferredFilters.service.includes(normalizedBugService)
        ) {
          return false;
        }
      }

      // Filter by project
      if (deferredFilters.projectName.length > 0) {
        const normalizedBugProject = normalizeFilterValue(
          'projectName',
          bug.projectName || '',
          projectOptions
        );
        if (
          !normalizedBugProject ||
          !deferredFilters.projectName.includes(normalizedBugProject)
        ) {
          return false;
        }
      }

      // Filter by assignee
      if (deferredFilters.assigneeId.length > 0) {
        // If filter is active, bug must have assignee and it must match
        const assigneeId = bug.assignee?.id;
        if (!assigneeId || !deferredFilters.assigneeId.includes(assigneeId)) {
          return false;
        }
      }

      // Filter by reporter
      if (deferredFilters.reporterId.length > 0) {
        // If filter is active, bug must have reporter and it must match
        const reporterId = bug.reporter?.id;
        if (!reporterId || !deferredFilters.reporterId.includes(reporterId)) {
          return false;
        }
      }

      // Filter by date range
      if (deferredFilters.dateFrom || deferredFilters.dateTo) {
        const bugDate = parseAPIDate(bug.createdAt);

        // Validate bug date before filtering
        if (!bugDate || isNaN(bugDate.getTime())) {
          return false; // Skip bugs with invalid dates
        }

        if (deferredFilters.dateFrom && bugDate < deferredFilters.dateFrom) {
          return false;
        }

        if (deferredFilters.dateTo) {
          const endOfDay = new Date(deferredFilters.dateTo);
          endOfDay.setHours(23, 59, 59, 999);
          if (bugDate > endOfDay) {
            return false;
          }
        }
      }

      // Filter by custom parameters (supports system fields like browser)
      const parsedCustomFields = parseCustomFields(bug.customFields);

      for (const param of customParameters || []) {
        const filterValue = deferredFilters[param.field];
        if (
          filterValue &&
          Array.isArray(filterValue) &&
          filterValue.length > 0
        ) {
          const bugValueRaw = getBugValueForParam(
            bug,
            param,
            parsedCustomFields
          );

          const optionList = Array.isArray(param.options)
            ? (param.options as string[])
            : [];

          if (
            bugValueRaw === undefined ||
            bugValueRaw === null ||
            bugValueRaw === ''
          ) {
            return false;
          }

          if (Array.isArray(bugValueRaw)) {
            const bugValues = bugValueRaw
              .map((v) => pickCanonicalValue(v, optionList))
              .filter(Boolean);
            const selectedValues = filterValue.map((v: string) =>
              pickCanonicalValue(v, optionList)
            );

            const hasMatch = selectedValues.some((fv) =>
              bugValues.some((bv) => bv.toLowerCase() === fv.toLowerCase())
            );

            if (!hasMatch) return false;
          } else {
            const bugValue = pickCanonicalValue(bugValueRaw, optionList);
            if (!bugValue) return false;

            const hasMatch = filterValue.some(
              (fv: string) =>
                pickCanonicalValue(fv, optionList).toLowerCase() ===
                bugValue.toLowerCase()
            );

            if (!hasMatch) return false;
          }
        }
      }

      return true;
    });
  }, [
    bugs,
    deferredFilters,
    customParameters,
    statusOptions,
    priorityOptions,
    severityOptions,
    environmentOptions,
    serviceOptions,
    projectOptions,
  ]);

  // Calculate chart data
  const bugsByStatusData = useMemo(() => {
    const statusCounts: Record<string, { name: string; value: number }> = {};

    // Count bugs for each status
    filteredBugs.forEach((bug) => {
      const canonicalStatus = pickCanonicalValue(bug.status, statusOptions);
      const name = formatStatusLabel(canonicalStatus || bug.status || '');
      const key = name.toLowerCase();

      if (!statusCounts[key]) {
        statusCounts[key] = { name, value: 0 };
      }
      statusCounts[key].value += 1;
    });

    // Filter out count 0 - only show data that exists
    return Object.values(statusCounts).filter((item) => item.value > 0);
  }, [filteredBugs, statusOptions]);

  const bugsByPriorityData = useMemo(() => {
    const priorityCounts: Record<string, number> = {};

    // Count bugs for each priority
    filteredBugs.forEach((bug) => {
      const priority = (bug.priority || '').toLowerCase();
      if (priority) {
        priorityCounts[priority] = (priorityCounts[priority] || 0) + 1;
      }
    });

    // Filter out count 0 - only show data that exists
    return Object.entries(priorityCounts)
      .filter(([_, count]) => count > 0)
      .map(([name, count]) => ({
        name: name.charAt(0).toUpperCase() + name.slice(1),
        count,
      }));
  }, [filteredBugs, priorityOptions]);

  const bugsBySeverityData = useMemo(() => {
    const severityCounts: Record<string, number> = {};

    // Count bugs for each severity
    filteredBugs.forEach((bug) => {
      const severity = (bug.severity || '').toLowerCase();
      if (severity) {
        severityCounts[severity] = (severityCounts[severity] || 0) + 1;
      }
    });

    // Filter out count 0 - only show data that exists
    return Object.entries(severityCounts)
      .filter(([_, count]) => count > 0)
      .map(([name, count]) => ({
        name: name.charAt(0).toUpperCase() + name.slice(1),
        count,
      }));
  }, [filteredBugs, severityOptions]);

  const bugsByUserData = useMemo(() => {
    const userCounts: Record<string, number> = {};
    filteredBugs.forEach((bug) => {
      const userName =
        users.find((u) => u.id === bug.assignee?.id)?.fullName || 'Unassigned';
      userCounts[userName] = (userCounts[userName] || 0) + 1;
    });
    return Object.entries(userCounts)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10); // Top 10
  }, [filteredBugs, users]);

  const bugsByReporterData = useMemo(() => {
    const reporterCounts: Record<string, number> = {};
    filteredBugs.forEach((bug) => {
      const reporterName =
        users.find((u) => u.id === bug.reporter?.id)?.fullName || 'Unknown';
      reporterCounts[reporterName] = (reporterCounts[reporterName] || 0) + 1;
    });
    return Object.entries(reporterCounts)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10); // Top 10
  }, [filteredBugs, users]);

  const bugsByProjectData = useMemo(() => {
    const projectCounts: Record<string, number> = {};
    filteredBugs.forEach((bug) => {
      const projectName = bug.projectName || 'No Project';
      projectCounts[projectName] = (projectCounts[projectName] || 0) + 1;
    });
    return Object.entries(projectCounts)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);
  }, [filteredBugs]);

  const bugsByServiceData = useMemo(() => {
    const serviceCounts: Record<string, { name: string; value: number }> = {};

    // Count bugs for each service
    filteredBugs.forEach((bug) => {
      const canonicalService = pickCanonicalValue(bug.service, serviceOptions);
      const name = canonicalService || bug.service || 'No Service';
      const key = name.toLowerCase();

      if (!serviceCounts[key]) {
        serviceCounts[key] = { name, value: 0 };
      }
      serviceCounts[key].value += 1;
    });

    // Filter out count 0 - only show data that exists
    return Object.values(serviceCounts).filter((item) => item.value > 0);
  }, [filteredBugs, serviceOptions]);

  const bugsByEnvironmentData = useMemo(() => {
    const envCounts: Record<string, { name: string; value: number }> = {};

    // Count bugs for each environment
    filteredBugs.forEach((bug) => {
      const canonicalEnv = pickCanonicalValue(
        bug.environment,
        environmentOptions
      );
      const name = formatEnvironmentLabel(canonicalEnv || bug.environment);
      const key = name.toLowerCase();

      if (!envCounts[key]) {
        envCounts[key] = { name, value: 0 };
      }
      envCounts[key].value += 1;
    });

    // Filter out count 0 - only show data that exists
    return Object.values(envCounts).filter((item) => item.value > 0);
  }, [filteredBugs, environmentOptions]);

  // Dynamic charts for custom parameters (select and multiselect types only)
  const bugsByCustomFieldData = useMemo(() => {
    const customFieldCharts: Record<string, { name: string; count: number }[]> =
      {};

    customParameters.forEach((param: any) => {
      // Only create charts for select and multiselect types
      if (param.type === 'select' || param.type === 'multiselect') {
        const valueCounts: Record<string, number> = {};
        const optionList = Array.isArray(param.options)
          ? (param.options as string[])
          : [];

        // Initialize all options from parameters with count 0
        optionList.forEach((option) => {
          const key = option.toLowerCase();
          valueCounts[key] = 0;
        });

        // Count bugs for each option
        filteredBugs.forEach((bug) => {
          const parsedCustomFields = parseCustomFields(bug.customFields);
          const rawValue = getBugValueForParam(bug, param, parsedCustomFields);

          if (Array.isArray(rawValue)) {
            rawValue.forEach((v: string) => {
              const canonical = pickCanonicalValue(v, optionList);
              if (!canonical) return;

              const key = canonical.toLowerCase();
              valueCounts[key] = (valueCounts[key] || 0) + 1;
            });
          } else if (
            rawValue !== undefined &&
            rawValue !== null &&
            rawValue !== ''
          ) {
            const canonical = pickCanonicalValue(rawValue, optionList);
            if (!canonical) return;

            const key = canonical.toLowerCase();
            valueCounts[key] = (valueCounts[key] || 0) + 1;
          }
        });

        // Map to chart format with proper capitalization, filter out count 0
        customFieldCharts[param.field] = Object.entries(valueCounts)
          .filter(([_, count]) => count > 0)
          .map(([key, count]) => {
            // Find the original option name (with proper case) from optionList
            const originalName =
              optionList.find(
                (opt) => opt.toLowerCase() === key.toLowerCase()
              ) || key;
            return { name: originalName, count };
          })
          .sort((a, b) => b.count - a.count);
      }
    });

    return customFieldCharts;
  }, [filteredBugs, customParameters]);

  // Number field statistics and histogram data
  const numberFieldStats = useMemo(() => {
    const stats: Record<
      string,
      {
        mean: number;
        median: number;
        min: number;
        max: number;
        stdDev: number;
        count: number;
        histogram: { range: string; count: number }[];
      }
    > = {};

    customParameters.forEach((param: any) => {
      if (param.type === 'number') {
        const values: number[] = [];

        filteredBugs.forEach((bug) => {
          const customFields = bug.customFields
            ? typeof bug.customFields === 'string'
              ? JSON.parse(bug.customFields)
              : bug.customFields
            : {};

          const value = customFields[param.field];
          if (value !== undefined && value !== null && !isNaN(Number(value))) {
            values.push(Number(value));
          }
        });

        if (values.length > 0) {
          // Sort for median and min/max
          const sorted = [...values].sort((a, b) => a - b);

          // Calculate statistics
          const sum = values.reduce((acc, val) => acc + val, 0);
          const mean = sum / values.length;
          const median =
            values.length % 2 === 0
              ? (sorted[values.length / 2 - 1] + sorted[values.length / 2]) / 2
              : sorted[Math.floor(values.length / 2)];
          const min = sorted[0];
          const max = sorted[sorted.length - 1];

          // Calculate standard deviation
          const squaredDiffs = values.map((val) => Math.pow(val - mean, 2));
          const variance =
            squaredDiffs.reduce((acc, val) => acc + val, 0) / values.length;
          const stdDev = Math.sqrt(variance);

          // Create histogram bins (10 bins)
          const numBins = Math.min(10, values.length);
          const binSize = (max - min) / numBins || 1;
          const bins: number[] = new Array(numBins).fill(0);

          values.forEach((val) => {
            const binIndex = Math.min(
              Math.floor((val - min) / binSize),
              numBins - 1
            );
            bins[binIndex]++;
          });

          const histogram = bins.map((count, index) => {
            const rangeStart = (min + index * binSize).toFixed(1);
            const rangeEnd = (min + (index + 1) * binSize).toFixed(1);
            return {
              range: `${rangeStart}-${rangeEnd}`,
              count,
            };
          });

          stats[param.field] = {
            mean: Number(mean.toFixed(2)),
            median: Number(median.toFixed(2)),
            min,
            max,
            stdDev: Number(stdDev.toFixed(2)),
            count: values.length,
            histogram,
          };
        }
      }
    });

    return stats;
  }, [filteredBugs, customParameters]);

  // Date field statistics and timeline data (Phase 7C)
  const dateFieldStats = useMemo(() => {
    const stats: Record<
      string,
      {
        earliest: string;
        latest: string;
        averageDaysFromNow: number;
        count: number;
        timeline: { period: string; count: number }[];
        groupBy: 'month' | 'week' | 'day';
      }
    > = {};

    customParameters.forEach((param: any) => {
      if (param.type === 'date' || param.type === 'datetime') {
        const dates: Date[] = [];

        filteredBugs.forEach((bug) => {
          const customFields = bug.customFields
            ? typeof bug.customFields === 'string'
              ? JSON.parse(bug.customFields)
              : bug.customFields
            : {};

          const value = customFields[param.field];
          if (value) {
            const date = new Date(value);
            // More robust date validation
            if (
              !isNaN(date.getTime()) &&
              date.getTime() !== 0 &&
              date.getFullYear() >= 1900
            ) {
              dates.push(date);
            }
          }
        });

        if (dates.length > 0) {
          // Sort dates
          const sorted = [...dates].sort((a, b) => a.getTime() - b.getTime());

          const earliest = sorted[0];
          const latest = sorted[sorted.length - 1];

          // Calculate average days from now
          const now = new Date();
          const totalDays = dates.reduce((sum, date) => {
            return sum + differenceInDays(now, date);
          }, 0);
          const averageDaysFromNow = Math.round(totalDays / dates.length);

          // Determine grouping strategy based on date range
          const daysDiff = differenceInDays(latest, earliest);
          let groupBy: 'month' | 'week' | 'day' = 'month';

          if (daysDiff <= 30) {
            groupBy = 'day';
          } else if (daysDiff <= 90) {
            groupBy = 'week';
          } else {
            groupBy = 'month';
          }

          // Group dates by period
          const periodCounts: Record<string, number> = {};

          dates.forEach((date) => {
            try {
              // Validate date before formatting
              if (!date || isNaN(date.getTime())) {
                return; // Skip invalid dates
              }

              let periodKey: string;

              if (groupBy === 'day') {
                periodKey = format(date, 'MMM dd, yyyy');
              } else if (groupBy === 'week') {
                // Get the start of the week
                const weekStart = new Date(date);
                weekStart.setDate(date.getDate() - date.getDay());
                if (isNaN(weekStart.getTime())) {
                  return; // Skip if weekStart is invalid
                }
                periodKey = `Week of ${format(weekStart, 'MMM dd')}`;
              } else {
                // month
                periodKey = format(date, 'MMM yyyy');
              }

              periodCounts[periodKey] = (periodCounts[periodKey] || 0) + 1;
            } catch (error) {
              console.error('Date formatting error:', error, date);
              // Skip invalid dates
            }
          });

          // Convert to timeline array and sort
          const timeline = Object.entries(periodCounts)
            .map(([period, count]) => ({ period, count }))
            .sort((a, b) => {
              // Parse dates for sorting
              try {
                const dateA = new Date(a.period.replace('Week of ', ''));
                const dateB = new Date(b.period.replace('Week of ', ''));

                // Validate dates before comparing
                if (isNaN(dateA.getTime()) || isNaN(dateB.getTime())) {
                  console.error(
                    'Invalid period dates for sorting:',
                    a.period,
                    b.period
                  );
                  return 0; // Keep original order if dates are invalid
                }

                return dateA.getTime() - dateB.getTime();
              } catch (error) {
                console.error(
                  'Error sorting timeline periods:',
                  error,
                  a.period,
                  b.period
                );
                return 0; // Keep original order on error
              }
            });

          try {
            stats[param.field] = {
              earliest: earliest.toISOString(),
              latest: latest.toISOString(),
              averageDaysFromNow,
              count: dates.length,
              timeline,
              groupBy,
            };
          } catch (error) {
            console.error(
              'Error formatting date stats:',
              error,
              earliest,
              latest
            );
            // Skip this parameter if date formatting fails
          }
        }
      }
    });

    return stats;
  }, [filteredBugs, customParameters]);

  // Correlation analysis: bugs grouped by two parameters
  const correlationData = useMemo(() => {
    if (
      !correlationParam1 ||
      !correlationParam2 ||
      correlationParam1 === correlationParam2
    ) {
      return null;
    }

    // Find parameter definitions
    const param1 = customParameters.find(
      (p: any) => p.field === correlationParam1
    );
    const param2 = customParameters.find(
      (p: any) => p.field === correlationParam2
    );

    if (!param1 || !param2) return null;

    // Get all possible values for param1 (already parsed by Drizzle ORM)
    const param1Values = (param1.options as string[]) || [];

    // Structure: { param1Value: { param2Value: count } }
    const correlationCounts: Record<string, Record<string, number>> = {};

    // Initialize counts
    param1Values.forEach((val: string) => {
      correlationCounts[val] = {};
    });

    // Count bugs for each combination
    filteredBugs.forEach((bug) => {
      const parsedCustomFields = parseCustomFields(bug.customFields);

      const rawValue1 = getBugValueForParam(bug, param1, parsedCustomFields);
      const rawValue2 = getBugValueForParam(bug, param2, parsedCustomFields);

      const value1 = Array.isArray(rawValue1) ? rawValue1[0] : rawValue1;
      const value2 = Array.isArray(rawValue2) ? rawValue2[0] : rawValue2;

      if (value1 && value2) {
        const canonical1 = pickCanonicalValue(value1, param1Values);
        const canonical2 = pickCanonicalValue(
          value2,
          (param2.options as string[]) || []
        );

        if (!canonical1 || !canonical2) return;

        if (!correlationCounts[canonical1]) {
          correlationCounts[canonical1] = {};
        }
        correlationCounts[canonical1][canonical2] =
          (correlationCounts[canonical1][canonical2] || 0) + 1;
      }
    });

    // Get all param2 values that appear in data
    const param2ValuesInData = new Set<string>();
    Object.values(correlationCounts).forEach((param2Counts) => {
      Object.keys(param2Counts).forEach((val) => param2ValuesInData.add(val));
    });

    // Format data for stacked/grouped bar chart
    const chartData = param1Values
      .map((param1Val: string) => {
        const row: any = { name: param1Val };
        param2ValuesInData.forEach((param2Val) => {
          row[param2Val] = correlationCounts[param1Val]?.[param2Val] || 0;
        });
        return row;
      })
      .filter((row: any) => {
        // Filter out rows with no data
        return Object.keys(row).some((key) => key !== 'name' && row[key] > 0);
      });

    return {
      data: chartData,
      param2Values: Array.from(param2ValuesInData),
      param1Label: param1.fieldLabel,
      param2Label: param2.fieldLabel,
    };
  }, [filteredBugs, customParameters, correlationParam1, correlationParam2]);

  const bugsOverTimeData = useMemo(() => {
    const last30Days = Array.from({ length: 30 }, (_, i) => {
      const date = new Date();
      date.setDate(date.getDate() - (29 - i));
      return date;
    });

    return last30Days.map((date) => {
      const dateStr = format(date, 'yyyy-MM-dd');
      const created = filteredBugs.filter((bug) => {
        try {
          const createdAt = parseAPIDate(bug.createdAt);
          if (!createdAt || isNaN(createdAt.getTime())) return false;
          return format(createdAt, 'yyyy-MM-dd') === dateStr;
        } catch (error) {
          console.error('Invalid createdAt date:', bug.createdAt, error);
          return false;
        }
      }).length;
      const resolved = filteredBugs.filter(
        (bug) =>
          bug.updatedAt &&
          (() => {
            try {
              const updatedAt = parseAPIDate(bug.updatedAt);
              if (!updatedAt || isNaN(updatedAt.getTime())) return false;
              return (
                format(updatedAt, 'yyyy-MM-dd') === dateStr &&
                (bug.status === 'resolved' || bug.status === 'closed')
              );
            } catch (error) {
              console.error('Invalid updatedAt date:', bug.updatedAt, error);
              return false;
            }
          })()
      ).length;

      return {
        date: format(date, 'MMM dd'),
        created,
        resolved,
      };
    });
  }, [filteredBugs]);

  // Calculate statistics
  const stats = useMemo(() => {
    const totalBugs = filteredBugs.length;
    const resolvedBugs = filteredBugs.filter(
      (b) => b.status === 'resolved' || b.status === 'closed'
    ).length;
    const resolutionRate =
      totalBugs > 0 ? Math.round((resolvedBugs / totalBugs) * 100) : 0;

    const resolutionTimes = filteredBugs
      .filter((b) => b.status === 'resolved' || b.status === 'closed')
      .map((b) => {
        try {
          const updatedAt = new Date(b.updatedAt || b.createdAt);
          const createdAt = new Date(b.createdAt);

          if (isNaN(updatedAt.getTime()) || isNaN(createdAt.getTime())) {
            console.error(
              'Invalid dates for resolution time calculation:',
              b.updatedAt,
              b.createdAt
            );
            return 0; // Return 0 days for invalid dates
          }

          return differenceInDays(updatedAt, createdAt);
        } catch (error) {
          console.error(
            'Error calculating resolution time:',
            error,
            b.updatedAt,
            b.createdAt
          );
          return 0; // Return 0 days on error
        }
      });

    const avgResolutionTime =
      resolutionTimes.length > 0
        ? Math.round(
            resolutionTimes.reduce((sum, days) => sum + days, 0) /
              resolutionTimes.length
          )
        : 0;

    const activeContributors = new Set(
      filteredBugs.map((b) => b.assignee?.id).filter(Boolean)
    ).size;

    return {
      totalBugs,
      resolvedBugs,
      resolutionRate,
      avgResolutionTime,
      activeContributors,
    };
  }, [filteredBugs]);

  // Filter change handler for AdvancedFilters
  const handleFilterChange = (nextFilters: AdvancedFilterState) => {
    setFilters(nextFilters);
  };

  // Clear all filters
  const handleClearFilters = () => {
    setFilters(DEFAULT_FILTERS);
  };

  // Check if any filter is active
  const hasActiveFilters =
    filters.status.length > 0 ||
    filters.priority.length > 0 ||
    filters.severity.length > 0 ||
    filters.environment.length > 0 ||
    filters.service.length > 0 ||
    filters.projectName.length > 0 ||
    filters.assigneeId.length > 0 ||
    filters.reporterId.length > 0 ||
    filters.dateFrom !== undefined ||
    filters.dateTo !== undefined ||
    customParameters.some((param: any) => {
      const filterValue = filters[param.field];
      return (
        filterValue && Array.isArray(filterValue) && filterValue.length > 0
      );
    });

  // Export report to CSV
  const handleExportReport = () => {
    if (!allowExport) return;

    // Base headers
    const baseHeaders = [
      'Bug ID',
      'Title',
      'Status',
      'Priority',
      'Severity',
      'Project',
      'Environment',
      'Assignee',
      'Reporter',
      'Created Date',
      'Resolution Days',
    ];

    // Add custom parameter headers
    const customHeaders = customParameters.map(
      (param: any) => param.fieldLabel
    );
    const headers = [...baseHeaders, ...customHeaders];

    const rows = filteredBugs.map((bug) => {
      const resolutionDays =
        bug.status === 'resolved' || bug.status === 'closed'
          ? (() => {
              try {
                const createdAt = parseAPIDate(bug.createdAt);
                if (!createdAt || isNaN(createdAt.getTime())) {
                  return 'Invalid date';
                }
                return differenceInDays(new Date(), createdAt);
              } catch (error) {
                console.error(
                  'Error calculating resolution days for export:',
                  bug.createdAt,
                  error
                );
                return 'Invalid date';
              }
            })()
          : 'N/A';

      // Base row data
      const baseRow = [
        `BUG-${getBugDisplayId(bug)}`,
        bug.title,
        bug.status,
        bug.priority,
        bug.severity,
        bug.projectName || 'N/A',
        bug.environment || 'N/A',
        users.find((u) => u.id === bug.assignee?.id)?.username || 'Unassigned',
        users.find((u) => u.id === bug.reporter?.id)?.username || 'Unknown',
        (() => {
          try {
            const date = parseAPIDate(bug.createdAt);
            if (!date || isNaN(date.getTime())) {
              return 'Invalid date';
            }
            return format(date, 'yyyy-MM-dd');
          } catch (error) {
            console.error(
              'Invalid createdAt date in export:',
              bug.createdAt,
              error
            );
            return 'Invalid date';
          }
        })(),
        resolutionDays,
      ];

      // Parse custom fields and add to row
      const parsedCustomFields = parseCustomFields(bug.customFields);

      const customRow = (customParameters || []).map((param: any) => {
        const rawValue = getBugValueForParam(bug, param, parsedCustomFields);

        const optionList = Array.isArray(param.options)
          ? (param.options as string[])
          : [];

        if (rawValue === undefined || rawValue === null || rawValue === '') {
          return 'N/A';
        }

        // Handle array values (multiselect)
        if (Array.isArray(rawValue)) {
          const canonicalValues = rawValue
            .map((val: unknown) => pickCanonicalValue(val, optionList))
            .filter(Boolean);
          return canonicalValues.length > 0
            ? canonicalValues.join('; ')
            : 'N/A';
        }

        // Handle single values
        const canonicalValue = pickCanonicalValue(rawValue, optionList);
        return canonicalValue || 'N/A';
      });

      return [...baseRow, ...customRow];
    });

    const csvContent = [
      headers.join(','),
      ...rows.map((row) => row.map((cell) => `"${cell}"`).join(',')),
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bug-report-${format(new Date(), 'yyyy-MM-dd')}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
  };

  // Loading state
  if (!canAccessReports) {
    console.log('Reports - ACCESS DENIED');
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-bold">Reports & Analytics</h1>
          <p className="text-muted-foreground mt-1">
            Comprehensive insights into bug tracking metrics
          </p>
        </div>
        <Card>
          <CardHeader>
            <CardTitle>Access Restricted</CardTitle>
            <CardDescription>
              You don't have permission to view reports. Reach out to an
              administrator if you need access.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="flex items-center gap-3 text-muted-foreground">
              <ShieldOff className="h-5 w-5" />
              <span>Reports are hidden for your role.</span>
            </div>
            <Button variant="outline" className="w-fit gap-2" asChild>
              <Link href="/">
                <RotateCcw className="h-4 w-4" />
                Back to Dashboard
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (bugsLoading || usersLoading) {
    return (
      <div className="flex items-center justify-center h-[60vh]">
        <div className="text-center space-y-4">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto"></div>
          <p className="text-muted-foreground">Loading reports...</p>
        </div>
      </div>
    );
  }

  // Empty state - no bugs in system
  if (bugs.length === 0) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-bold">Reports & Analytics</h1>
          <p className="text-muted-foreground mt-1">
            Comprehensive insights into bug tracking metrics
          </p>
        </div>
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12">
            <FileText className="h-12 w-12 text-muted-foreground mb-4" />
            <h3 className="text-lg font-semibold mb-2">No Data Available</h3>
            <p className="text-muted-foreground text-center">
              No bugs found in the system. Create your first bug to see reports.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Empty state - filters match no bugs
  if (filteredBugs.length === 0 && hasActiveFilters) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div>
            <h1 className="text-3xl font-bold">Reports & Analytics</h1>
            <p className="text-muted-foreground mt-1">
              No bugs match the selected filters
            </p>
          </div>
        </div>
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12">
            <Filter className="h-12 w-12 text-muted-foreground mb-4" />
            <h3 className="text-lg font-semibold mb-2">No Data Available</h3>
            <p className="text-muted-foreground text-center mb-4">
              No bugs match the selected filters. Try adjusting your filter
              criteria.
            </p>
            <Button onClick={handleClearFilters} variant="outline">
              <RotateCcw className="h-4 w-4 mr-2" />
              Clear Filters
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-3xl font-bold">Reports & Analytics</h1>
          <p className="text-muted-foreground mt-1">
            {hasActiveFilters
              ? `Showing ${filteredBugs.length} filtered bugs`
              : `Comprehensive insights across ${bugs.length} bugs`}
          </p>
        </div>
        {allowExport && (
          <Button
            onClick={handleExportReport}
            disabled={filteredBugs.length === 0}
            data-testid="button-export-report"
          >
            <Download className="h-4 w-4 mr-2" />
            Export Report ({filteredBugs.length} bugs)
          </Button>
        )}
      </div>

      {/* Advanced Filters - always visible without search/actions */}
      <AdvancedFilters
        filters={filters}
        onFilterChange={handleFilterChange}
        hideSearchAndActions={true}
        alwaysShowFilters={true}
      />

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Total Bugs
            </CardTitle>
            <FileText className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold">{stats.totalBugs}</div>
            <p className="text-xs text-muted-foreground mt-1">
              {hasActiveFilters ? 'Filtered results' : 'Across all projects'}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Resolution Rate
            </CardTitle>
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold">{stats.resolutionRate}%</div>
            <p className="text-xs text-muted-foreground mt-1">
              {stats.resolvedBugs} of {stats.totalBugs} resolved
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Avg Resolution Time
            </CardTitle>
            <CalendarIcon className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold">{stats.avgResolutionTime}</div>
            <p className="text-xs text-muted-foreground mt-1">
              Days to resolve bugs
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Active Contributors
            </CardTitle>
            <Users className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold">{stats.activeContributors}</div>
            <p className="text-xs text-muted-foreground mt-1">
              Team members assigned
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Bugs by Status Dev</CardTitle>
            <Button
              variant="outline"
              size="sm"
              onClick={() => toggleChartType('status')}
            >
              {chartTypes['status'] === 'pie' ? 'Bar Chart' : 'Pie Chart'}
            </Button>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={350}>
              {chartTypes['status'] === 'pie' ? (
                <PieChart>
                  <Pie
                    data={bugsByStatusData}
                    cx="50%"
                    cy="50%"
                    labelLine={false}
                    label={({
                      cx,
                      cy,
                      midAngle,
                      innerRadius,
                      outerRadius,
                      percent,
                      name,
                    }) => {
                      const RADIAN = Math.PI / 180;
                      const radius =
                        innerRadius + (outerRadius - innerRadius) * 0.5;
                      const x = cx + radius * Math.cos(-midAngle * RADIAN);
                      const y = cy + radius * Math.sin(-midAngle * RADIAN);

                      return (
                        <text
                          x={x}
                          y={y}
                          fill="white"
                          textAnchor="middle"
                          dominantBaseline="central"
                          className="font-semibold"
                          style={{
                            fontSize: '13px',
                            filter: 'drop-shadow(1px 1px 2px rgba(0,0,0,0.8))',
                          }}
                        >
                          {`${(percent * 100).toFixed(0)}%`}
                        </text>
                      );
                    }}
                    outerRadius={90}
                    fill="#8884d8"
                    dataKey="value"
                    animationBegin={0}
                    animationDuration={800}
                  >
                    {bugsByStatusData.map((entry, index) => (
                      <Cell
                        key={`cell-${index}`}
                        fill={COLORS[index % COLORS.length]}
                        stroke="white"
                        strokeWidth={2}
                      />
                    ))}
                  </Pie>
                  <Tooltip
                    content={({ active, payload }) => {
                      if (active && payload && payload.length) {
                        const data = payload[0].payload;
                        return (
                          <div className="bg-popover text-popover-foreground border border-border rounded-lg p-3 shadow-lg">
                            <p className="font-semibold">{data.name}</p>
                            <p className="text-sm">{`${(
                              (data.value /
                                bugsByStatusData.reduce(
                                  (sum, item) => sum + item.value,
                                  0
                                )) *
                              100
                            ).toFixed(1)}%`}</p>
                          </div>
                        );
                      }
                      return null;
                    }}
                  />
                  <Legend
                    wrapperStyle={{
                      paddingTop: '20px',
                    }}
                    onClick={(entry) => {
                      // Legend click functionality can be added here if needed
                      console.log('Legend clicked:', entry);
                    }}
                  />
                </PieChart>
              ) : (
                <BarChart data={bugsByStatusData}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    className="stroke-border"
                  />
                  <XAxis dataKey="name" className="text-xs" />
                  <YAxis className="text-xs" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'hsl(var(--popover))',
                      color: 'hsl(var(--popover-foreground))',
                      border: '1px solid hsl(var(--border))',
                      borderRadius: '6px',
                    }}
                  />
                  <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                    {bugsByStatusData.map((entry, index) => (
                      <Cell
                        key={`cell-${index}`}
                        fill={COLORS[index % COLORS.length]}
                      />
                    ))}
                  </Bar>
                </BarChart>
              )}
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Bugs by Priority</CardTitle>
            <Button
              variant="outline"
              size="sm"
              onClick={() => toggleChartType('priority')}
            >
              {chartTypes['priority'] === 'pie' ? 'Bar Chart' : 'Pie Chart'}
            </Button>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={350}>
              {chartTypes['priority'] === 'pie' ? (
                <PieChart>
                  <Pie
                    data={bugsByPriorityData}
                    cx="50%"
                    cy="50%"
                    labelLine={false}
                    label={({
                      cx,
                      cy,
                      midAngle,
                      innerRadius,
                      outerRadius,
                      percent,
                    }) => {
                      const RADIAN = Math.PI / 180;
                      const radius =
                        innerRadius + (outerRadius - innerRadius) * 0.5;
                      const x = cx + radius * Math.cos(-midAngle * RADIAN);
                      const y = cy + radius * Math.sin(-midAngle * RADIAN);
                      return (
                        <text
                          x={x}
                          y={y}
                          fill="white"
                          textAnchor="middle"
                          dominantBaseline="central"
                          className="font-semibold"
                          style={{
                            fontSize: '13px',
                            filter: 'drop-shadow(1px 1px 2px rgba(0,0,0,0.8))',
                          }}
                        >
                          {`${(percent * 100).toFixed(0)}%`}
                        </text>
                      );
                    }}
                    outerRadius={90}
                    fill="#8884d8"
                    dataKey="count"
                  >
                    {bugsByPriorityData.map((entry, index) => (
                      <Cell
                        key={`cell-${index}`}
                        fill={COLORS[index % COLORS.length]}
                        stroke="white"
                        strokeWidth={2}
                      />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'hsl(var(--popover))',
                      color: 'hsl(var(--popover-foreground))',
                      border: '1px solid hsl(var(--border))',
                      borderRadius: '6px',
                    }}
                  />
                  <Legend
                    wrapperStyle={{
                      paddingTop: '20px',
                    }}
                  />
                </PieChart>
              ) : (
                <BarChart data={bugsByPriorityData}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    className="stroke-border"
                  />
                  <XAxis dataKey="name" className="text-xs" />
                  <YAxis className="text-xs" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'hsl(var(--popover))',
                      color: 'hsl(var(--popover-foreground))',
                      border: '1px solid hsl(var(--border))',
                      borderRadius: '6px',
                    }}
                  />
                  <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                    {bugsByPriorityData.map((entry, index) => (
                      <Cell
                        key={`cell-${index}`}
                        fill={COLORS[index % COLORS.length]}
                      />
                    ))}
                  </Bar>
                </BarChart>
              )}
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Bugs by Severity</CardTitle>
            <Button
              variant="outline"
              size="sm"
              onClick={() => toggleChartType('severity')}
            >
              {chartTypes['severity'] === 'pie' ? 'Bar Chart' : 'Pie Chart'}
            </Button>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={300}>
              {chartTypes['severity'] === 'pie' ? (
                <PieChart>
                  <Pie
                    data={bugsBySeverityData}
                    cx="50%"
                    cy="50%"
                    labelLine={false}
                    label={({
                      cx,
                      cy,
                      midAngle,
                      innerRadius,
                      outerRadius,
                      percent,
                    }) => {
                      const RADIAN = Math.PI / 180;
                      const radius =
                        innerRadius + (outerRadius - innerRadius) * 0.5;
                      const x = cx + radius * Math.cos(-midAngle * RADIAN);
                      const y = cy + radius * Math.sin(-midAngle * RADIAN);
                      return (
                        <text
                          x={x}
                          y={y}
                          fill="white"
                          textAnchor="middle"
                          dominantBaseline="central"
                          className="font-semibold"
                          style={{
                            fontSize: '13px',
                            filter: 'drop-shadow(1px 1px 2px rgba(0,0,0,0.8))',
                          }}
                        >
                          {`${(percent * 100).toFixed(0)}%`}
                        </text>
                      );
                    }}
                    outerRadius={90}
                    fill="#8884d8"
                    dataKey="count"
                  >
                    {bugsBySeverityData.map((entry, index) => (
                      <Cell
                        key={`cell-${index}`}
                        fill={COLORS[index % COLORS.length]}
                        stroke="white"
                        strokeWidth={2}
                      />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'hsl(var(--popover))',
                      color: 'hsl(var(--popover-foreground))',
                      border: '1px solid hsl(var(--border))',
                      borderRadius: '6px',
                    }}
                  />
                  <Legend
                    wrapperStyle={{
                      paddingTop: '20px',
                    }}
                  />
                </PieChart>
              ) : (
                <BarChart data={bugsBySeverityData}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    className="stroke-border"
                  />
                  <XAxis dataKey="name" className="text-xs" />
                  <YAxis className="text-xs" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'hsl(var(--popover))',
                      color: 'hsl(var(--popover-foreground))',
                      border: '1px solid hsl(var(--border))',
                      borderRadius: '6px',
                    }}
                  />
                  <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                    {bugsBySeverityData.map((entry, index) => (
                      <Cell
                        key={`cell-${index}`}
                        fill={COLORS[index % COLORS.length]}
                      />
                    ))}
                  </Bar>
                </BarChart>
              )}
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Bugs by User (Top 10 Assignees)</CardTitle>
        </CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={400}>
            <BarChart data={bugsByUserData} layout="vertical">
              <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
              <XAxis type="number" className="text-xs" />
              <YAxis
                dataKey="name"
                type="category"
                width={120}
                className="text-xs"
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: 'hsl(var(--popover))',
                  color: 'hsl(var(--popover-foreground))',
                  border: '1px solid hsl(var(--border))',
                  borderRadius: '6px',
                }}
              />
              <Bar dataKey="count" fill={COLORS[2]} radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Bugs by Reporter (Top 10)</CardTitle>
        </CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={400}>
            <BarChart data={bugsByReporterData} layout="vertical">
              <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
              <XAxis type="number" className="text-xs" />
              <YAxis
                dataKey="name"
                type="category"
                width={120}
                className="text-xs"
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: 'hsl(var(--popover))',
                  color: 'hsl(var(--popover-foreground))',
                  border: '1px solid hsl(var(--border))',
                  borderRadius: '6px',
                }}
              />
              <Bar dataKey="count" fill={COLORS[4]} radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Bugs by Project</CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={bugsByProjectData} layout="vertical">
                <CartesianGrid
                  strokeDasharray="3 3"
                  className="stroke-border"
                />
                <XAxis type="number" className="text-xs" />
                <YAxis
                  dataKey="name"
                  type="category"
                  width={100}
                  className="text-xs"
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'hsl(var(--popover))',
                    color: 'hsl(var(--popover-foreground))',
                    border: '1px solid hsl(var(--border))',
                    borderRadius: '6px',
                  }}
                />
                <Bar dataKey="count" fill={COLORS[3]} radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Bugs by Environment</CardTitle>
            <Button
              variant="outline"
              size="sm"
              onClick={() => toggleChartType('environment')}
            >
              {chartTypes['environment'] === 'pie' ? 'Bar Chart' : 'Pie Chart'}
            </Button>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={350}>
              {chartTypes['environment'] === 'pie' ? (
                <PieChart>
                  <Pie
                    data={bugsByEnvironmentData}
                    cx="50%"
                    cy="50%"
                    labelLine={false}
                    label={({
                      cx,
                      cy,
                      midAngle,
                      innerRadius,
                      outerRadius,
                      percent,
                      name,
                    }) => {
                      const RADIAN = Math.PI / 180;
                      const radius =
                        innerRadius + (outerRadius - innerRadius) * 0.5;
                      const x = cx + radius * Math.cos(-midAngle * RADIAN);
                      const y = cy + radius * Math.sin(-midAngle * RADIAN);

                      return (
                        <text
                          x={x}
                          y={y}
                          fill="white"
                          textAnchor="middle"
                          dominantBaseline="central"
                          className="font-semibold"
                          style={{
                            fontSize: '13px',
                            filter: 'drop-shadow(1px 1px 2px rgba(0,0,0,0.8))',
                          }}
                        >
                          {`${(percent * 100).toFixed(0)}%`}
                        </text>
                      );
                    }}
                    outerRadius={90}
                    fill="#8884d8"
                    dataKey="value"
                    animationBegin={0}
                    animationDuration={800}
                  >
                    {bugsByEnvironmentData.map((entry, index) => (
                      <Cell
                        key={`cell-${index}`}
                        fill={COLORS[index % COLORS.length]}
                        stroke="white"
                        strokeWidth={2}
                      />
                    ))}
                  </Pie>
                  <Tooltip
                    content={({ active, payload }) => {
                      if (active && payload && payload.length) {
                        const data = payload[0].payload;
                        return (
                          <div className="bg-popover text-popover-foreground border border-border rounded-lg p-3 shadow-lg">
                            <p className="font-semibold">{data.name}</p>
                            <p className="text-sm">{`${(
                              (data.value /
                                bugsByEnvironmentData.reduce(
                                  (sum, item) => sum + item.value,
                                  0
                                )) *
                              100
                            ).toFixed(1)}%`}</p>
                          </div>
                        );
                      }
                      return null;
                    }}
                  />
                  <Legend
                    wrapperStyle={{
                      paddingTop: '20px',
                    }}
                    onClick={(entry) => {
                      // Legend click functionality can be added here if needed
                      console.log('Legend clicked:', entry);
                    }}
                  />
                </PieChart>
              ) : (
                <BarChart data={bugsByEnvironmentData}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    className="stroke-border"
                  />
                  <XAxis dataKey="name" className="text-xs" />
                  <YAxis className="text-xs" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'hsl(var(--popover))',
                      color: 'hsl(var(--popover-foreground))',
                      border: '1px solid hsl(var(--border))',
                      borderRadius: '6px',
                    }}
                  />
                  <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                    {bugsByEnvironmentData.map((entry, index) => (
                      <Cell
                        key={`cell-${index}`}
                        fill={COLORS[index % COLORS.length]}
                      />
                    ))}
                  </Bar>
                </BarChart>
              )}
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* Service Chart */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>Bugs by Service</CardTitle>
          <Button
            variant="outline"
            size="sm"
            onClick={() => toggleChartType('service')}
          >
            {chartTypes['service'] === 'pie' ? 'Bar Chart' : 'Pie Chart'}
          </Button>
        </CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={350}>
            {chartTypes['service'] === 'pie' ? (
              <PieChart>
                <Pie
                  data={bugsByServiceData}
                  cx="50%"
                  cy="50%"
                  labelLine={false}
                  label={({
                    cx,
                    cy,
                    midAngle,
                    innerRadius,
                    outerRadius,
                    percent,
                    name,
                  }) => {
                    const RADIAN = Math.PI / 180;
                    const radius =
                      innerRadius + (outerRadius - innerRadius) * 0.5;
                    const x = cx + radius * Math.cos(-midAngle * RADIAN);
                    const y = cy + radius * Math.sin(-midAngle * RADIAN);

                    return (
                      <text
                        x={x}
                        y={y}
                        fill="white"
                        textAnchor="middle"
                        dominantBaseline="central"
                        className="font-semibold"
                        style={{
                          fontSize: '13px',
                          filter: 'drop-shadow(1px 1px 2px rgba(0,0,0,0.8))',
                        }}
                      >
                        {`${(percent * 100).toFixed(0)}%`}
                      </text>
                    );
                  }}
                  outerRadius={120}
                  fill="#8884d8"
                  dataKey="value"
                >
                  {bugsByServiceData.map((entry, index) => (
                    <Cell
                      key={`cell-${index}`}
                      fill={COLORS[index % COLORS.length]}
                    />
                  ))}
                </Pie>
                <Tooltip
                  content={(payload) => {
                    if (
                      payload.active &&
                      payload.payload &&
                      payload.payload[0]
                    ) {
                      const data = payload.payload[0].payload;
                      return (
                        <div className="bg-popover text-popover-foreground border border-border rounded-lg p-3 shadow-lg">
                          <p className="font-semibold">{data.name}</p>
                          <p className="text-sm">{`${(
                            (data.value /
                              bugsByServiceData.reduce(
                                (sum, item) => sum + item.value,
                                0
                              )) *
                            100
                          ).toFixed(1)}%`}</p>
                        </div>
                      );
                    }
                    return null;
                  }}
                />
                <Legend
                  wrapperStyle={{
                    paddingTop: '20px',
                  }}
                />
              </PieChart>
            ) : (
              <BarChart data={bugsByServiceData}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  className="stroke-border"
                />
                <XAxis dataKey="name" className="text-xs" />
                <YAxis className="text-xs" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'hsl(var(--popover))',
                    color: 'hsl(var(--popover-foreground))',
                    border: '1px solid hsl(var(--border))',
                    borderRadius: '6px',
                  }}
                />
                <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                  {bugsByServiceData.map((entry, index) => (
                    <Cell
                      key={`cell-${index}`}
                      fill={COLORS[index % COLORS.length]}
                    />
                  ))}
                </Bar>
              </BarChart>
            )}
          </ResponsiveContainer>
        </CardContent>
      </Card>

      {/* Dynamic Custom Parameter Charts */}
      {(customParameters || []).length > 0 && (
        <div className="space-y-6">
          <div className="flex items-center gap-2">
            <PieChartIcon className="h-5 w-5 text-primary" />
            <h2 className="text-2xl font-bold">Custom Parameter Analytics</h2>
          </div>
          <p className="text-sm text-muted-foreground">
            Distribution analysis for custom fields. Click the chart type button
            to switch between Bar and Pie views.
          </p>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {customParameters.map((param: any) => {
              if (param.type === 'select' || param.type === 'multiselect') {
                const chartData = bugsByCustomFieldData[param.field] || [];

                if (chartData.length === 0) return null;

                // ✅ FIX: Deduplicate chart data
                const dedupedChartData = chartData.reduce(
                  (acc: any[], item: any) => {
                    const existing = acc.find(
                      (x) => x.name.toLowerCase() === item.name.toLowerCase()
                    );
                    if (existing) {
                      existing.count += item.count;
                    } else {
                      acc.push({ ...item });
                    }
                    return acc;
                  },
                  []
                );

                // Get chart type preference (default to 'pie' for better visualization)
                const chartType = chartTypes[param.field] || 'pie';

                // Prepare data for PieChart (needs 'value' instead of 'count')
                const pieData = dedupedChartData.map((item) => ({
                  name: item.name,
                  value: item.count,
                }));

                return (
                  <Card key={param.field}>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-4">
                      <CardTitle>Bugs by {param.fieldLabel}</CardTitle>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => toggleChartType(param.field)}
                        className="gap-2"
                      >
                        {chartType === 'pie' ? (
                          <>
                            <BarChart3 className="h-4 w-4" />
                            <span className="hidden sm:inline">Bar Chart</span>
                          </>
                        ) : (
                          <>
                            <PieChartIcon className="h-4 w-4" />
                            <span className="hidden sm:inline">Pie Chart</span>
                          </>
                        )}
                      </Button>
                    </CardHeader>
                    <CardContent>
                      {chartType === 'bar' ? (
                        <ResponsiveContainer width="100%" height={300}>
                          <BarChart data={dedupedChartData}>
                            <CartesianGrid
                              strokeDasharray="3 3"
                              className="stroke-border"
                            />
                            <XAxis dataKey="name" className="text-xs" />
                            <YAxis className="text-xs" />
                            <Tooltip
                              contentStyle={{
                                backgroundColor: 'hsl(var(--popover))',
                                color: 'hsl(var(--popover-foreground))',
                                border: '1px solid hsl(var(--border))',
                                borderRadius: '6px',
                              }}
                            />
                            <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                              {dedupedChartData.map((entry, index) => (
                                <Cell
                                  key={`cell-${index}`}
                                  fill={COLORS[index % COLORS.length]}
                                />
                              ))}
                            </Bar>
                          </BarChart>
                        </ResponsiveContainer>
                      ) : (
                        <ResponsiveContainer width="100%" height={300}>
                          <PieChart>
                            <Pie
                              data={pieData}
                              cx="50%"
                              cy="50%"
                              labelLine={false}
                              label={({
                                cx,
                                cy,
                                midAngle,
                                innerRadius,
                                outerRadius,
                                percent,
                                name,
                              }) => {
                                const RADIAN = Math.PI / 180;
                                const radius =
                                  innerRadius +
                                  (outerRadius - innerRadius) * 0.5;
                                const x =
                                  cx + radius * Math.cos(-midAngle * RADIAN);
                                const y =
                                  cy + radius * Math.sin(-midAngle * RADIAN);

                                return (
                                  <text
                                    x={x}
                                    y={y}
                                    fill="white"
                                    textAnchor="middle"
                                    dominantBaseline="central"
                                    className="font-semibold"
                                    style={{
                                      fontSize: '12px',
                                      filter:
                                        'drop-shadow(1px 1px 2px rgba(0,0,0,0.8))',
                                    }}
                                  >
                                    {`${(percent * 100).toFixed(0)}%`}
                                  </text>
                                );
                              }}
                              outerRadius={90}
                              fill="#8884d8"
                              dataKey="value"
                              animationBegin={0}
                              animationDuration={800}
                            >
                              {pieData.map((entry, index) => (
                                <Cell
                                  key={`cell-${index}`}
                                  fill={COLORS[index % COLORS.length]}
                                  stroke="white"
                                  strokeWidth={2}
                                />
                              ))}
                            </Pie>
                            <Tooltip
                              content={({ active, payload }) => {
                                if (active && payload && payload.length) {
                                  const data = payload[0].payload;
                                  return (
                                    <div className="bg-popover text-popover-foreground border border-border rounded-lg p-3 shadow-lg">
                                      <p className="font-semibold">
                                        {data.name}
                                      </p>
                                      <p className="text-sm">{`${(
                                        (data.value /
                                          pieData.reduce(
                                            (sum, item) => sum + item.value,
                                            0
                                          )) *
                                        100
                                      ).toFixed(1)}%`}</p>
                                    </div>
                                  );
                                }
                                return null;
                              }}
                            />
                            <Legend
                              wrapperStyle={{
                                paddingTop: '20px',
                              }}
                              onClick={(entry) => {
                                // Legend click functionality can be added here if needed
                                console.log('Legend clicked:', entry);
                              }}
                            />
                          </PieChart>
                        </ResponsiveContainer>
                      )}
                    </CardContent>
                  </Card>
                );
              }
              return null;
            })}
          </div>
        </div>
      )}

      {/* Number Field Statistics and Histograms */}
      {Object.keys(numberFieldStats).length > 0 && (
        <div className="space-y-6">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-5 w-5 text-primary" />
            <h2 className="text-2xl font-bold">Number Field Analytics</h2>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {customParameters.map((param: any) => {
              if (param.type !== 'number') return null;

              const stats = numberFieldStats[param.field];
              if (!stats) return null;

              return (
                <Card key={param.field}>
                  <CardHeader>
                    <CardTitle>{param.fieldLabel} Distribution</CardTitle>
                    <CardDescription>
                      Statistical analysis and histogram
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {/* Statistics Cards */}
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      <div className="bg-muted p-3 rounded-lg">
                        <p className="text-xs text-muted-foreground">Mean</p>
                        <p className="text-lg font-bold">{stats.mean}</p>
                      </div>
                      <div className="bg-muted p-3 rounded-lg">
                        <p className="text-xs text-muted-foreground">Median</p>
                        <p className="text-lg font-bold">{stats.median}</p>
                      </div>
                      <div className="bg-muted p-3 rounded-lg">
                        <p className="text-xs text-muted-foreground">Std Dev</p>
                        <p className="text-lg font-bold">{stats.stdDev}</p>
                      </div>
                      <div className="bg-muted p-3 rounded-lg">
                        <p className="text-xs text-muted-foreground">Min</p>
                        <p className="text-lg font-bold">{stats.min}</p>
                      </div>
                      <div className="bg-muted p-3 rounded-lg">
                        <p className="text-xs text-muted-foreground">Max</p>
                        <p className="text-lg font-bold">{stats.max}</p>
                      </div>
                      <div className="bg-muted p-3 rounded-lg">
                        <p className="text-xs text-muted-foreground">Count</p>
                        <p className="text-lg font-bold">{stats.count}</p>
                      </div>
                    </div>

                    {/* Histogram */}
                    <div>
                      <p className="text-sm font-medium mb-2">
                        Distribution Histogram
                      </p>
                      <ResponsiveContainer width="100%" height={250}>
                        <BarChart data={stats.histogram}>
                          <CartesianGrid
                            strokeDasharray="3 3"
                            className="stroke-border"
                          />
                          <XAxis
                            dataKey="range"
                            className="text-xs"
                            angle={-45}
                            textAnchor="end"
                            height={70}
                          />
                          <YAxis className="text-xs" />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: 'hsl(var(--popover))',
                              color: 'hsl(var(--popover-foreground))',
                              border: '1px solid hsl(var(--border))',
                              borderRadius: '6px',
                            }}
                          />
                          <Bar
                            dataKey="count"
                            fill={COLORS[2]}
                            radius={[4, 4, 0, 0]}
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>

                    {/* Insights */}
                    {stats.stdDev !== undefined && (
                      <div className="bg-blue-50 dark:bg-blue-950 p-3 rounded-lg border border-blue-200 dark:border-blue-800">
                        <p className="text-xs font-medium text-blue-900 dark:text-blue-100 mb-1">
                          📊 Insights
                        </p>
                        <p className="text-xs text-blue-800 dark:text-blue-200">
                          {stats.stdDev < (stats.max - stats.min) * 0.2
                            ? 'Low variability - values are clustered around the mean'
                            : stats.stdDev > (stats.max - stats.min) * 0.4
                              ? 'High variability - values are widely spread'
                              : 'Moderate variability - relatively even distribution'}
                        </p>
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {/* Date Field Analytics (Phase 7C: Step 5) */}
      {Object.keys(dateFieldStats).length > 0 && (
        <div className="space-y-6">
          <div className="flex items-center gap-2">
            <CalendarIcon className="h-5 w-5 text-primary" />
            <h2 className="text-2xl font-bold">Date Field Analytics</h2>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {customParameters.map((param: any) => {
              if (param.type !== 'date' && param.type !== 'datetime')
                return null;

              const stats = dateFieldStats[param.field];
              if (!stats) return null;

              return (
                <Card key={param.field}>
                  <CardHeader>
                    <CardTitle>{param.fieldLabel} Timeline</CardTitle>
                    <CardDescription>
                      Time series analysis and distribution
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {/* Statistics Cards */}
                    <div className="grid grid-cols-2 sm:grid-cols-2 gap-3">
                      <div className="bg-muted p-3 rounded-lg">
                        <p className="text-xs text-muted-foreground">
                          Earliest Date
                        </p>
                        <p className="text-sm font-bold">
                          {(() => {
                            try {
                              const date = new Date(stats.earliest);
                              if (isNaN(date.getTime())) {
                                return 'Invalid date';
                              }
                              return format(date, 'MMM dd, yyyy');
                            } catch (error) {
                              console.error(
                                'Invalid earliest date:',
                                stats.earliest,
                                error
                              );
                              return 'Invalid date';
                            }
                          })()}
                        </p>
                      </div>
                      <div className="bg-muted p-3 rounded-lg">
                        <p className="text-xs text-muted-foreground">
                          Latest Date
                        </p>
                        <p className="text-sm font-bold">
                          {(() => {
                            try {
                              const date = new Date(stats.latest);
                              if (isNaN(date.getTime())) {
                                return 'Invalid date';
                              }
                              return format(date, 'MMM dd, yyyy');
                            } catch (error) {
                              console.error(
                                'Invalid latest date:',
                                stats.latest,
                                error
                              );
                              return 'Invalid date';
                            }
                          })()}
                        </p>
                      </div>
                      <div className="bg-muted p-3 rounded-lg">
                        <p className="text-xs text-muted-foreground">
                          Avg Age (days)
                        </p>
                        <p className="text-lg font-bold">
                          {stats.averageDaysFromNow > 0
                            ? `${stats.averageDaysFromNow} ago`
                            : stats.averageDaysFromNow < 0
                              ? `In ${Math.abs(stats.averageDaysFromNow)} days`
                              : 'Today'}
                        </p>
                      </div>
                      <div className="bg-muted p-3 rounded-lg">
                        <p className="text-xs text-muted-foreground">
                          Total Count
                        </p>
                        <p className="text-lg font-bold">{stats.count}</p>
                      </div>
                    </div>

                    {/* Timeline Chart */}
                    <div>
                      <p className="text-sm font-medium mb-2">
                        Distribution Timeline
                        <span className="text-xs text-muted-foreground ml-2">
                          (Grouped by {stats.groupBy})
                        </span>
                      </p>
                      <ResponsiveContainer width="100%" height={250}>
                        <BarChart data={stats.timeline}>
                          <CartesianGrid
                            strokeDasharray="3 3"
                            className="stroke-border"
                          />
                          <XAxis
                            dataKey="period"
                            className="text-xs"
                            angle={-45}
                            textAnchor="end"
                            height={70}
                          />
                          <YAxis className="text-xs" />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: 'hsl(var(--popover))',
                              color: 'hsl(var(--popover-foreground))',
                              border: '1px solid hsl(var(--border))',
                              borderRadius: '6px',
                            }}
                          />
                          <Bar
                            dataKey="count"
                            fill={COLORS[0]}
                            radius={[4, 4, 0, 0]}
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>

                    {/* Insights */}
                    <div className="bg-purple-50 dark:bg-purple-950 p-3 rounded-lg border border-purple-200 dark:border-purple-800">
                      <p className="text-xs font-medium text-purple-900 dark:text-purple-100 mb-1">
                        📅 Insights
                      </p>
                      <p className="text-xs text-purple-800 dark:text-purple-200">
                        {(() => {
                          try {
                            const latestDate = new Date(stats.latest);
                            const earliestDate = new Date(stats.earliest);

                            if (
                              isNaN(latestDate.getTime()) ||
                              isNaN(earliestDate.getTime())
                            ) {
                              return 'Invalid date range - cannot calculate insights';
                            }

                            const daysDiff = differenceInDays(
                              latestDate,
                              earliestDate
                            );

                            if (daysDiff < 7) {
                              return 'All dates within one week - very concentrated timeline';
                            } else if (daysDiff < 30) {
                              return 'Dates span less than a month - recent and focused';
                            } else if (daysDiff < 90) {
                              return 'Dates span 1-3 months - moderate time range';
                            } else if (daysDiff < 365) {
                              return 'Dates span several months - extended timeline';
                            } else {
                              return `Dates span ${Math.round(
                                daysDiff / 365
                              )} year(s) - long-term data`;
                            }
                          } catch (error) {
                            console.error(
                              'Error calculating date insights:',
                              error
                            );
                            return 'Unable to calculate date insights due to invalid dates';
                          }
                        })()}
                      </p>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {/* Correlation Analysis */}
      {(customParameters || []).length >= 2 && (
        <Card>
          <CardHeader>
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <CardTitle>Correlation Analysis</CardTitle>
                <CardDescription className="mt-1">
                  Compare bugs across two custom parameters to identify patterns
                </CardDescription>
              </div>
              {correlationData && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setStackMode(
                      stackMode === 'stacked' ? 'grouped' : 'stacked'
                    )
                  }
                  className="gap-2"
                >
                  <BarChart3 className="h-4 w-4" />
                  {stackMode === 'stacked' ? 'Grouped' : 'Stacked'} View
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Parameter Selectors */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Primary Parameter (X-axis)</Label>
                <Select
                  value={correlationParam1}
                  onValueChange={setCorrelationParam1}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select parameter..." />
                  </SelectTrigger>
                  <SelectContent>
                    {customParameters
                      .filter(
                        (p: any) =>
                          p.type === 'select' || p.type === 'multiselect'
                      )
                      .map((param: any) => (
                        <SelectItem key={param.field} value={param.field}>
                          {param.fieldLabel}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>Secondary Parameter (Bars)</Label>
                <Select
                  value={correlationParam2}
                  onValueChange={setCorrelationParam2}
                  disabled={!correlationParam1}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select parameter..." />
                  </SelectTrigger>
                  <SelectContent>
                    {customParameters
                      .filter(
                        (p: any) =>
                          (p.type === 'select' || p.type === 'multiselect') &&
                          p.field !== correlationParam1
                      )
                      .map((param: any) => (
                        <SelectItem key={param.field} value={param.field}>
                          {param.fieldLabel}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Correlation Chart */}
            {correlationData && correlationData.data.length > 0 ? (
              <ResponsiveContainer width="100%" height={400}>
                <BarChart data={correlationData.data}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    className="stroke-border"
                  />
                  <XAxis
                    dataKey="name"
                    className="text-xs"
                    label={{
                      value: correlationData.param1Label,
                      position: 'insideBottom',
                      offset: -5,
                    }}
                  />
                  <YAxis
                    className="text-xs"
                    label={{
                      value: 'Bug Count',
                      angle: -90,
                      position: 'insideLeft',
                    }}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'hsl(var(--popover))',
                      color: 'hsl(var(--popover-foreground))',
                      border: '1px solid hsl(var(--border))',
                      borderRadius: '6px',
                    }}
                  />
                  <Legend
                    wrapperStyle={{ paddingTop: '10px' }}
                    payload={correlationData.param2Values.map((val, index) => ({
                      value: val,
                      type: 'square',
                      id: val,
                      color: COLORS[index % COLORS.length],
                    }))}
                  />
                  {correlationData.param2Values.map((param2Val, index) => (
                    <Bar
                      key={param2Val}
                      dataKey={param2Val}
                      stackId={stackMode === 'stacked' ? 'stack' : undefined}
                      fill={COLORS[index % COLORS.length]}
                      radius={
                        stackMode === 'grouped' ? [4, 4, 0, 0] : undefined
                      }
                    />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            ) : correlationParam1 && correlationParam2 ? (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <BarChart3 className="h-12 w-12 text-muted-foreground mb-4" />
                <p className="text-muted-foreground">
                  No data available for this parameter combination.
                </p>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <BarChart3 className="h-12 w-12 text-muted-foreground mb-4" />
                <p className="text-muted-foreground">
                  Select two parameters above to analyze their correlation.
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Bugs Trend (Last 30 Days)</CardTitle>
        </CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={350}>
            <LineChart data={bugsOverTimeData}>
              <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
              <XAxis dataKey="date" className="text-xs" />
              <YAxis className="text-xs" />
              <Tooltip
                contentStyle={{
                  backgroundColor: 'hsl(var(--popover))',
                  color: 'hsl(var(--popover-foreground))',
                  border: '1px solid hsl(var(--border))',
                  borderRadius: '6px',
                }}
              />
              <Legend />
              <Line
                type="monotone"
                dataKey="created"
                stroke={COLORS[0]}
                strokeWidth={2}
                name="Created"
              />
              <Line
                type="monotone"
                dataKey="resolved"
                stroke={COLORS[3]}
                strokeWidth={2}
                name="Resolved"
              />
            </LineChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      {/* Calendar View */}
      <CalendarView bugs={filteredBugs} />
    </div>
  );
}

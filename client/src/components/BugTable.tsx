import { useEffect, useMemo, useState } from 'react';
import { FixedSizeList } from 'react-window';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Checkbox } from '@/components/ui/checkbox';
import { StatusBadge, type BugStatus } from './StatusBadge';
import { PriorityBadge, type BugPriority } from './PriorityBadge';
import { SeverityBadge } from './SeverityBadge';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Eye, ArrowUp, ArrowDown, ChevronsUpDown } from 'lucide-react';
import { useLocation } from 'wouter';
import type { BugWithRelations } from '@/lib/api';
import { DataTablePagination } from '@/components/DataTablePagination';
import { formatDateTime, parseAPIDate } from '@/lib/date';
import { cn, renderCustomFieldValue } from '@/lib/utils';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { BugTableCard } from './BugTableCard';
import {
  formatEnvironmentLabel,
  formatServiceLabel,
} from '@shared/normalizers';
import {
  getParameterDisplayValue,
  getParameterOptions,
} from '@shared/parameter-utils';

// Keep old interface for backwards compatibility
export interface Bug {
  id: string;
  title: string;
  status: BugStatus;
  priority: BugPriority;
  assignee?: {
    name: string;
    avatar?: string;
  };
  reporter: string;
  created: string;
  updated: string;
  comments: number;
  browser?: string;
  version?: string;
}

interface BugTableProps {
  bugs: BugWithRelations[];
  onRowClick?: (bugId: string) => void;
  onRefresh?: () => void;
  selectable?: boolean;
  selectedBugs?: string[];
  onSelectionChange?: (selectedIds: string[]) => void;
}

// Helper to check if bug is API format
function isBugWithRelations(bug: any): bug is BugWithRelations {
  return bug.bugNumber !== undefined;
}

// Helper to get display ID - prioritize sheetRowId from sheet imports
function getBugDisplayId(bug: BugWithRelations): string {
  // Check if this bug was imported from sheet and has sheetRowId
  const customFields = bug.customFields || {};
  const sheetRowId = customFields.sheetRowId || customFields.sheet_row_id;

  if (sheetRowId) {
    // Use the original sheet ID for display
    return String(sheetRowId);
  }

  // Otherwise use the auto-increment bug_number
  return String(bug.bugNumber);
}

type SortDirection = 'asc' | 'desc';
type SortKey =
  | 'identifier'
  | 'title'
  | 'status'
  | 'priority'
  | 'severity'
  | 'created';

const statusRank: Record<string, number> = {
  new: 0,
  in_progress: 1,
  testing: 2,
  resolved: 3,
  closed: 4,
};

const priorityRank: Record<string, number> = {
  critical: 4,
  high: 3,
  medium: 2,
  low: 1,
};

const severityRank: Record<string, number> = {
  critical: 4,
  major: 3,
  minor: 2,
  trivial: 1,
};

export function BugTable({
  bugs,
  onRowClick,
  selectable = false,
  selectedBugs = [],
  onSelectionChange,
}: BugTableProps) {
  const [, setLocation] = useLocation();
  const [sortConfig, setSortConfig] = useState<{
    key: SortKey;
    direction: SortDirection;
  }>({ key: 'created', direction: 'desc' });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [viewMode, setViewMode] = useState<'table' | 'card'>('table');

  // Responsive view mode based on screen size
  useEffect(() => {
    const handleResize = () => {
      setViewMode(window.innerWidth < 768 ? 'card' : 'table');
    };
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Fetch custom parameters for dynamic columns with auto-refresh
  const { data: parametersData, isLoading: _loadingParameters } = useQuery({
    queryKey: ['bug-parameters'],
    queryFn: () => api.getParameters(),
    staleTime: 0,
    refetchOnMount: true,
    refetchOnWindowFocus: true,
  });

  // Filter only user-defined (custom) parameters that are not system fields
  const customParameters = useMemo(() => {
    if (!parametersData?.data) return [];
    return parametersData.data
      .filter((param: any) => {
        const isActive = param.isActive === 1 || param.isActive === true;
        const isSystem =
          param.isSystemField === 1 || param.isSystemField === true;
        return isActive && !isSystem;
      })
      .sort((a: any, b: any) => a.order - b.order);
  }, [parametersData]);

  // Get service parameter options for dynamic display
  const serviceOptions = useMemo(() => {
    return getParameterOptions(parametersData, 'service');
  }, [parametersData]);

  // Helper to format service display with dynamic parameter options
  const formatServiceDisplay = (value: string | null | undefined) => {
    const displayValue = getParameterDisplayValue(value, serviceOptions);
    return displayValue || formatServiceLabel(value); // fallback to hardcoded if no match
  };

  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      const allIds = bugs.map((bug) => {
        const isApiFormat = isBugWithRelations(bug);
        return isApiFormat ? bug.id : bug.id;
      });
      onSelectionChange?.(allIds);
    } else {
      onSelectionChange?.([]);
    }
  };

  const handleSelectBug = (bugId: string, checked: boolean) => {
    if (checked) {
      onSelectionChange?.([...selectedBugs, bugId]);
    } else {
      onSelectionChange?.(selectedBugs.filter((id) => id !== bugId));
    }
  };

  const allSelected = bugs.length > 0 && selectedBugs.length === bugs.length;
  const someSelected = selectedBugs.length > 0 && !allSelected;

  const getCreatedTimestamp = (bug: BugWithRelations | Bug) => {
    if (isBugWithRelations(bug)) {
      const date = parseAPIDate(bug.createdAt);
      return date ? date.getTime() : 0;
    }
    const parsed = Date.parse(bug.created);
    return Number.isNaN(parsed) ? 0 : parsed;
  };

  const getSeverityValue = (bug: BugWithRelations | Bug) => {
    if (isBugWithRelations(bug)) {
      return severityRank[bug.severity] ?? 0;
    }
    return severityRank['minor'];
  };

  const getIdentifierValue = (bug: BugWithRelations | Bug) => {
    if (isBugWithRelations(bug)) {
      if (bug.bugNumber !== undefined && bug.bugNumber !== null) {
        return bug.bugNumber;
      }
      return bug.id;
    }
    return bug.id;
  };

  const getStatusValue = (bug: BugWithRelations | Bug) => {
    const value = String(bug.status).replace('-', '_');
    return statusRank[value] ?? 99;
  };

  const getPriorityValue = (bug: BugWithRelations | Bug) => {
    const value = String(bug.priority).toLowerCase();
    return priorityRank[value] ?? 0;
  };

  const sortedBugs = useMemo(() => {
    const sorted = [...bugs];
    const directionMultiplier = sortConfig.direction === 'asc' ? 1 : -1;

    const compareValues = (valueA: unknown, valueB: unknown) => {
      if (valueA === valueB) return 0;
      if (valueA === undefined || valueA === null)
        return -1 * directionMultiplier;
      if (valueB === undefined || valueB === null)
        return 1 * directionMultiplier;

      if (typeof valueA === 'number' && typeof valueB === 'number') {
        return (valueA - valueB) * directionMultiplier;
      }

      return (
        String(valueA).localeCompare(String(valueB), undefined, {
          sensitivity: 'base',
        }) * directionMultiplier
      );
    };

    sorted.sort((a, b) => {
      switch (sortConfig.key) {
        case 'identifier':
          return compareValues(getIdentifierValue(a), getIdentifierValue(b));
        case 'title':
          return compareValues(a.title, b.title);
        case 'status':
          return compareValues(getStatusValue(a), getStatusValue(b));
        case 'priority':
          return compareValues(getPriorityValue(a), getPriorityValue(b));
        case 'severity':
          return compareValues(getSeverityValue(a), getSeverityValue(b));
        case 'created':
        default:
          return compareValues(getCreatedTimestamp(a), getCreatedTimestamp(b));
      }
    });

    return sorted;
  }, [bugs, sortConfig]);

  const paginatedBugs = useMemo(() => {
    const startIndex = (page - 1) * pageSize;
    return sortedBugs.slice(startIndex, startIndex + pageSize);
  }, [sortedBugs, page, pageSize]);

  useEffect(() => {
    const totalPages = Math.max(1, Math.ceil(sortedBugs.length / pageSize));
    if (page > totalPages) {
      setPage(totalPages);
    }
  }, [sortedBugs.length, pageSize, page]);

  const toggleSort = (key: SortKey) => {
    setSortConfig((previous) => {
      if (previous.key === key) {
        return {
          key,
          direction: previous.direction === 'asc' ? 'desc' : 'asc',
        };
      }
      return { key, direction: 'asc' };
    });
  };

  const renderSortIcon = (key: SortKey) => {
    if (sortConfig.key !== key) {
      return <ChevronsUpDown className="h-4 w-4 text-muted-foreground" />;
    }

    return sortConfig.direction === 'asc' ? (
      <ArrowUp className="h-4 w-4 text-foreground" />
    ) : (
      <ArrowDown className="h-4 w-4 text-foreground" />
    );
  };

  const renderSortableHeader = (
    label: string,
    key: SortKey,
    options?: { className?: string; align?: 'left' | 'right' | 'center' }
  ) => (
    <TableHead
      className={cn('whitespace-nowrap', options?.className)}
      key={key}
    >
      <button
        type="button"
        onClick={() => toggleSort(key)}
        className={cn(
          'group flex w-full items-center gap-1 text-xs font-semibold text-muted-foreground transition hover:text-foreground sm:text-sm',
          options?.align === 'right'
            ? 'justify-end text-right'
            : options?.align === 'center'
              ? 'justify-center text-center'
              : 'justify-start text-left'
        )}
      >
        {options?.align === 'right' ? (
          <>
            {renderSortIcon(key)}
            <span className="truncate">{label}</span>
          </>
        ) : (
          <>
            <span className="truncate">{label}</span>
            {renderSortIcon(key)}
          </>
        )}
      </button>
    </TableHead>
  );

  // Card view for mobile
  if (viewMode === 'card') {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-3">
          {paginatedBugs.map((bug) => {
            const isApiFormat = isBugWithRelations(bug);
            const bugId = isApiFormat ? bug.id : bug.id;

            return (
              <BugTableCard
                key={bugId}
                bug={bug as BugWithRelations}
                onClick={() => {
                  if (onRowClick) {
                    onRowClick(bugId);
                  } else {
                    setLocation(`/bugs/${bugId}`);
                  }
                }}
              />
            );
          })}
        </div>

        <DataTablePagination
          page={page}
          pageSize={pageSize}
          totalItems={sortedBugs.length}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }}
        />
      </div>
    );
  }

  // Table view for desktop
  return (
    <div className="rounded-md border overflow-hidden">
      <div className="overflow-x-auto">
        <Table>
          <TableHeader className="sticky top-0 bg-background z-10">
            <TableRow>
              {selectable && (
                <TableHead className="w-12">
                  <Checkbox
                    checked={allSelected}
                    onCheckedChange={handleSelectAll}
                    aria-label="Select all"
                    className={
                      someSelected ? 'data-[state=checked]:bg-muted' : ''
                    }
                  />
                </TableHead>
              )}
              {renderSortableHeader('ID', 'identifier', {
                className: 'w-24 min-w-[96px]',
              })}
              {renderSortableHeader('Title', 'title', {
                className: 'min-w-[200px]',
              })}
              {renderSortableHeader('Status Dev', 'status', {
                className: 'w-28 min-w-[112px]',
              })}
              {renderSortableHeader('Priority', 'priority', {
                className: 'w-28 min-w-[112px]',
              })}
              {renderSortableHeader('Severity', 'severity', {
                className: 'w-28 min-w-[112px] hidden md:table-cell',
              })}
              <TableHead className="w-32 hidden lg:table-cell">
                Project Name
              </TableHead>
              <TableHead className="w-32 hidden lg:table-cell">
                Environment
              </TableHead>
              <TableHead className="w-32 hidden lg:table-cell">
                Service
              </TableHead>
              <TableHead className="w-40 hidden sm:table-cell">
                Assignee
              </TableHead>
              {renderSortableHeader('Created Date', 'created', {
                className: 'w-32 hidden md:table-cell',
              })}
              {/* Dynamic Custom Columns */}
              {customParameters.map((param: any) => (
                <TableHead
                  key={param.field}
                  className="w-32 hidden lg:table-cell"
                >
                  {param.fieldLabel}
                </TableHead>
              ))}
              <TableHead className="w-20 text-center">Details</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {paginatedBugs.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={13 + customParameters.length + (selectable ? 1 : 0)}
                  className="text-center py-8 text-muted-foreground"
                >
                  No bugs found
                </TableCell>
              </TableRow>
            ) : (
              paginatedBugs.map((bug) => {
                const isApiFormat = isBugWithRelations(bug);
                const displayId = isApiFormat ? getBugDisplayId(bug) : bug.id;
                const bugId = isApiFormat ? `BUG-${displayId}` : bug.id;
                const actualBugId = isApiFormat ? bug.id : bug.id;
                const isSelected = selectedBugs.includes(actualBugId);
                const created = isApiFormat
                  ? (() => {
                      const formatted = formatDateTime(
                        bug.createdAt,
                        'dd-MM-yyyy'
                      );
                      if (formatted === 'Invalid date') {
                        console.error(
                          'Invalid createdAt date in BugTable:',
                          bug.createdAt
                        );
                      }
                      return formatted;
                    })()
                  : bug.created;
                const _commentsCount = isApiFormat
                  ? Array.isArray(bug.comments)
                    ? bug.comments.length
                    : 0
                  : bug.comments || 0;
                const assigneeName = isApiFormat
                  ? bug.assignee?.name || 'Unassigned'
                  : bug.assignee?.name || 'Unassigned';

                return (
                  <TableRow
                    key={bug.id}
                    className="hover-elevate cursor-pointer"
                    onClick={() => onRowClick?.(bug.id)}
                    data-testid={`row-bug-${bug.id}`}
                  >
                    {selectable && (
                      <TableCell onClick={(e) => e.stopPropagation()}>
                        <Checkbox
                          checked={isSelected}
                          onCheckedChange={(checked) =>
                            handleSelectBug(actualBugId, checked as boolean)
                          }
                          aria-label={`Select ${bugId}`}
                        />
                      </TableCell>
                    )}
                    <TableCell
                      className="font-mono text-sm font-medium"
                      data-testid={`text-bug-id-${bug.id}`}
                    >
                      {bugId}
                    </TableCell>
                    <TableCell className="font-medium max-w-md truncate">
                      {bug.title}
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={bug.status} />
                    </TableCell>
                    <TableCell>
                      <PriorityBadge priority={bug.priority} />
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      <SeverityBadge
                        severity={isApiFormat ? bug.severity : 'minor'}
                      />
                    </TableCell>
                    <TableCell className="hidden lg:table-cell text-center">
                      {isApiFormat && bug.projectName && (
                        <span className="text-xs px-2 py-1 rounded-md bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200 font-medium text-center block">
                          {bug.projectName}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="hidden lg:table-cell">
                      {isApiFormat && (
                        <span className="text-xs px-2 py-1 rounded-md bg-muted">
                          {formatEnvironmentLabel(bug.environment)}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="hidden lg:table-cell">
                      {isApiFormat && bug.service && (
                        <span className="text-xs px-2 py-1 rounded-md bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200">
                          {formatServiceDisplay(bug.service)}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      {bug.assignee ? (
                        <div className="flex items-center gap-2">
                          <Avatar className="h-6 w-6">
                            <AvatarFallback className="text-xs">
                              {assigneeName
                                .split(' ')
                                .map((n) => n[0])
                                .join('')
                                .toUpperCase()}
                            </AvatarFallback>
                          </Avatar>
                          <span className="text-sm">{assigneeName}</span>
                        </div>
                      ) : (
                        <span className="text-sm text-muted-foreground">
                          Unassigned
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground hidden md:table-cell">
                      {created}
                    </TableCell>
                    {/* Dynamic Custom Field Cells */}
                    {customParameters.map((param: any) => {
                      // Get parameter options for dynamic display
                      const paramOptions = getParameterOptions(
                        parametersData,
                        param.field
                      );

                      const displayValue = renderCustomFieldValue(
                        bug.customFields,
                        param.field,
                        isApiFormat,
                        paramOptions // Pass options for dynamic display
                      );

                      return (
                        <TableCell
                          key={param.field}
                          className="hidden lg:table-cell text-sm"
                        >
                          {displayValue === '—' ? (
                            <span className="text-muted-foreground">—</span>
                          ) : (
                            displayValue
                          )}
                        </TableCell>
                      );
                    })}
                    <TableCell className="text-center">
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={(e) => {
                          e.stopPropagation();
                          setLocation(`/bugs/${actualBugId}`);
                        }}
                        data-testid={`button-view-${bug.id}`}
                        aria-label={`View details for ${bugId}`}
                      >
                        <Eye className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>
      {sortedBugs.length > 0 && (
        <div className="border-t px-4 py-3">
          <DataTablePagination
            page={page}
            pageSize={pageSize}
            totalItems={sortedBugs.length}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />
        </div>
      )}
    </div>
  );
}

import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { Search, Filter, X, Calendar } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import {
  formatEnvironmentLabel,
  normalizeEnvironmentOptions,
  sanitizeEnvironmentOption,
} from '@shared/normalizers';

export interface BugFilterValues {
  search?: string;
  status?: string;
  priority?: string;
  severity?: string;
  environment?: string;
  service?: string; // Keep as string for backward compatibility (BugList will handle array)
  serviceType?: string; // Keep as string for backward compatibility
  projectName?: string;
  assignee?: string;
  reporter?: string;
  dateFrom?: string;
  dateTo?: string;
  myBugsOnly?: boolean;
}

interface AdvancedBugFiltersProps {
  filters: BugFilterValues;
  onFilterChange: (filters: BugFilterValues) => void;
  users?: Array<{ id: string; username: string; fullName: string | null }>;
  currentUserId?: string;
}

export function AdvancedBugFilters({
  filters,
  onFilterChange,
  users = [],
  currentUserId,
}: AdvancedBugFiltersProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchValue, setSearchValue] = useState(filters.search || '');
  const prevSearchRef = useRef(filters.search || '');

  // Debounce search input - only trigger when searchValue actually changes
  useEffect(() => {
    if (searchValue === prevSearchRef.current) {
      return;
    }

    const timer = setTimeout(() => {
      prevSearchRef.current = searchValue;
      onFilterChange({
        ...filters,
        search: searchValue === '' ? undefined : searchValue,
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [searchValue]); // Only depend on searchValue

  // Fetch service options from parameters
  const { data: serviceOptionsResponse, isLoading: serviceLoading } = useQuery({
    queryKey: ['parameter-options', 'service'],
    queryFn: () => api.getParameterOptions('service'),
  });
  const serviceOptions = serviceOptionsResponse?.data?.options || [];

  // Fetch serviceType options from parameters
  const { data: serviceTypeOptionsResponse, isLoading: serviceTypeLoading } =
    useQuery({
      queryKey: ['parameter-options', 'serviceType'],
      queryFn: () => api.getParameterOptions('serviceType'),
    });
  const serviceTypeOptions = serviceTypeOptionsResponse?.data?.options || [];

  // Fetch environment options from parameters with a safe fallback
  const { data: environmentOptionsResponse, isLoading: environmentLoading } =
    useQuery({
      queryKey: ['parameter-options', 'environment'],
      queryFn: () => api.getParameterOptions('environment'),
    });
  const environmentOptions = normalizeEnvironmentOptions(
    environmentOptionsResponse?.data?.options
  );

  const handleChange = useCallback(
    (key: keyof BugFilterValues, value: string | boolean) => {
      onFilterChange({
        ...filters,
        [key]: value === 'all' || value === '' ? undefined : value,
      });
    },
    [filters, onFilterChange]
  );

  const clearFilters = useCallback(() => {
    onFilterChange({});
    setSearchValue('');
  }, [onFilterChange]);

  const activeFilterCount = Object.keys(filters).filter(
    (key) => filters[key as keyof BugFilterValues] !== undefined
  ).length;

  const handleMyBugsToggle = useCallback(() => {
    if (filters.myBugsOnly) {
      // Clear my bugs filter
      const newFilters = { ...filters };
      delete newFilters.myBugsOnly;
      delete newFilters.assignee;
      onFilterChange(newFilters);
    } else {
      // Set to show only my bugs
      onFilterChange({
        ...filters,
        myBugsOnly: true,
        assignee: currentUserId,
      });
    }
  }, [filters, onFilterChange, currentUserId]);

  // Memoize user options for performance
  const userSelectItems = useMemo(
    () =>
      users.map((user) => (
        <SelectItem key={user.id} value={user.id}>
          {user.fullName || user.username}
        </SelectItem>
      )),
    [users]
  );

  // Memoize environment options
  const environmentSelectItems = useMemo(
    () =>
      environmentOptions.map((option: string) => {
        const value = sanitizeEnvironmentOption(option) ?? option;
        return (
          <SelectItem key={value} value={value}>
            {formatEnvironmentLabel(option)}
          </SelectItem>
        );
      }),
    [environmentOptions]
  );

  // Memoize service options
  const serviceSelectItems = useMemo(
    () =>
      serviceOptions.map((option: string) => (
        <SelectItem key={option} value={option}>
          {option}
        </SelectItem>
      )),
    [serviceOptions]
  );

  // Memoize serviceType options
  const serviceTypeSelectItems = useMemo(
    () =>
      serviceTypeOptions.map((option: string) => (
        <SelectItem key={option} value={option}>
          {option}
        </SelectItem>
      )),
    [serviceTypeOptions]
  );

  return (
    <Card className="p-4">
      <div className="flex items-center gap-4 mb-4">
        <div className="flex-1">
          <div className="relative">
            <Search
              className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              placeholder="Search bugs by title or description..."
              value={searchValue}
              onChange={(e) => setSearchValue(e.target.value)}
              className="pl-10"
              aria-label="Search bugs"
            />
          </div>
        </div>

        {currentUserId && (
          <Button
            variant={filters.myBugsOnly ? 'default' : 'outline'}
            onClick={handleMyBugsToggle}
            aria-label={
              filters.myBugsOnly ? 'Show all bugs' : 'Show my bugs only'
            }
          >
            My Bugs
          </Button>
        )}

        <Collapsible open={isOpen} onOpenChange={setIsOpen}>
          <CollapsibleTrigger asChild>
            <Button
              variant="outline"
              className="gap-2"
              aria-label="Toggle advanced filters"
            >
              <Filter className="h-4 w-4" aria-hidden="true" />
              Filters
              {activeFilterCount > 0 && (
                <Badge
                  variant="secondary"
                  className="ml-1"
                  aria-label={`${activeFilterCount} active filters`}
                >
                  {activeFilterCount}
                </Badge>
              )}
            </Button>
          </CollapsibleTrigger>
        </Collapsible>

        {activeFilterCount > 0 && (
          <Button
            variant="ghost"
            size="sm"
            onClick={clearFilters}
            className="gap-2"
            aria-label="Clear all filters"
          >
            <X className="h-4 w-4" aria-hidden="true" />
            Clear
          </Button>
        )}
      </div>

      <Collapsible open={isOpen} onOpenChange={setIsOpen}>
        <CollapsibleContent>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 pt-4 border-t">
            {/* Status Filter */}
            <div className="space-y-2">
              <Label htmlFor="status">Status</Label>
              <Select
                value={filters.status || 'all'}
                onValueChange={(value) => handleChange('status', value)}
              >
                <SelectTrigger id="status">
                  <SelectValue placeholder="All Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Status</SelectItem>
                  <SelectItem value="new">New</SelectItem>
                  <SelectItem value="in_progress">In Progress</SelectItem>
                  <SelectItem value="testing">Testing</SelectItem>
                  <SelectItem value="resolved">Resolved</SelectItem>
                  <SelectItem value="closed">Closed</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Priority Filter */}
            <div className="space-y-2">
              <Label htmlFor="priority">Priority</Label>
              <Select
                value={filters.priority || 'all'}
                onValueChange={(value) => handleChange('priority', value)}
              >
                <SelectTrigger id="priority">
                  <SelectValue placeholder="All Priority" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Priority</SelectItem>
                  <SelectItem value="blocker">Blocker</SelectItem>
                  <SelectItem value="critical">Critical</SelectItem>
                  <SelectItem value="high">High</SelectItem>
                  <SelectItem value="medium">Medium</SelectItem>
                  <SelectItem value="low">Low</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Severity Filter */}
            <div className="space-y-2">
              <Label htmlFor="severity">Severity</Label>
              <Select
                value={filters.severity || 'all'}
                onValueChange={(value) => handleChange('severity', value)}
              >
                <SelectTrigger id="severity">
                  <SelectValue placeholder="All Severity" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Severity</SelectItem>
                  <SelectItem value="critical">Critical</SelectItem>
                  <SelectItem value="major">Major</SelectItem>
                  <SelectItem value="minor">Minor</SelectItem>
                  <SelectItem value="trivial">Trivial</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Environment Filter */}
            <div className="space-y-2">
              <Label htmlFor="environment">Environment</Label>
              <Select
                value={filters.environment || 'all'}
                onValueChange={(value) => handleChange('environment', value)}
              >
                <SelectTrigger id="environment">
                  <SelectValue placeholder="All Environments" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Environments</SelectItem>
                  {environmentLoading ? (
                    <SelectItem disabled>Loading environments...</SelectItem>
                  ) : (
                    environmentSelectItems
                  )}
                </SelectContent>
              </Select>
            </div>

            {/* Service Filter */}
            <div className="space-y-2">
              <Label htmlFor="service">Service</Label>
              <Select
                value={filters.service || 'all'}
                onValueChange={(value) => handleChange('service', value)}
              >
                <SelectTrigger id="service">
                  <SelectValue placeholder="All Services" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Services</SelectItem>
                  {serviceLoading ? (
                    <SelectItem disabled>Loading services...</SelectItem>
                  ) : (
                    serviceSelectItems
                  )}
                </SelectContent>
              </Select>
            </div>

            {/* Service Type Filter */}
            <div className="space-y-2">
              <Label htmlFor="serviceType">Service Type</Label>
              <Select
                value={filters.serviceType || 'all'}
                onValueChange={(value) => handleChange('serviceType', value)}
              >
                <SelectTrigger id="serviceType">
                  <SelectValue placeholder="All Service Types" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Service Types</SelectItem>
                  {serviceTypeLoading ? (
                    <SelectItem disabled>Loading service types...</SelectItem>
                  ) : (
                    serviceTypeSelectItems
                  )}
                </SelectContent>
              </Select>
            </div>

            {/* Project Name Filter */}
            <div className="space-y-2">
              <Label htmlFor="projectName">Project Name</Label>
              <Input
                id="projectName"
                placeholder="Enter project name..."
                value={filters.projectName || ''}
                onChange={(e) => handleChange('projectName', e.target.value)}
              />
            </div>

            {/* Assignee Filter */}
            <div className="space-y-2">
              <Label htmlFor="assignee">Assignee</Label>
              <Select
                value={filters.assignee || 'all'}
                onValueChange={(value) => handleChange('assignee', value)}
              >
                <SelectTrigger id="assignee">
                  <SelectValue placeholder="All Assignees" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Assignees</SelectItem>
                  <SelectItem value="unassigned">Unassigned</SelectItem>
                  {userSelectItems}
                </SelectContent>
              </Select>
            </div>

            {/* Reporter Filter */}
            <div className="space-y-2">
              <Label htmlFor="reporter">Reporter</Label>
              <Select
                value={filters.reporter || 'all'}
                onValueChange={(value) => handleChange('reporter', value)}
              >
                <SelectTrigger id="reporter">
                  <SelectValue placeholder="All Reporters" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Reporters</SelectItem>
                  {userSelectItems}
                </SelectContent>
              </Select>
            </div>

            {/* Date From */}
            <div className="space-y-2">
              <Label htmlFor="dateFrom">
                <Calendar className="inline h-4 w-4 mr-1" aria-hidden="true" />
                Date From
              </Label>
              <Input
                id="dateFrom"
                type="date"
                value={filters.dateFrom || ''}
                onChange={(e) => handleChange('dateFrom', e.target.value)}
                aria-label="Date from"
              />
            </div>

            {/* Date To */}
            <div className="space-y-2">
              <Label htmlFor="dateTo">
                <Calendar className="inline h-4 w-4 mr-1" aria-hidden="true" />
                Date To
              </Label>
              <Input
                id="dateTo"
                type="date"
                value={filters.dateTo || ''}
                onChange={(e) => handleChange('dateTo', e.target.value)}
                aria-label="Date to"
              />
            </div>
          </div>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  );
}

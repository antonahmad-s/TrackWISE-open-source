import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Search, Filter, X } from 'lucide-react';
import { useState, useCallback } from 'react';
import { Card } from '@/components/ui/card';

export interface FilterState {
  search: string;
  status: string;
  priority: string;
  assignee: string;
  service: string;
  serviceType: string;
}

interface BugFiltersProps {
  onFilterChange?: (filters: FilterState) => void;
}

export function BugFilters({ onFilterChange }: BugFiltersProps) {
  const [filters, setFilters] = useState<FilterState>({
    search: '',
    status: 'all',
    priority: 'all',
    assignee: 'all',
    service: 'all',
    serviceType: 'all',
  });
  const [showFilters, setShowFilters] = useState<boolean>(false);

  const handleFilterChange = useCallback(
    (key: keyof FilterState, value: string) => {
      const newFilters = { ...filters, [key]: value };
      setFilters(newFilters);
      onFilterChange?.(newFilters);
    },
    [filters, onFilterChange]
  );

  const clearFilters = useCallback(() => {
    const cleared: FilterState = {
      search: '',
      status: 'all',
      priority: 'all',
      assignee: 'all',
      service: 'all',
      serviceType: 'all',
    };
    setFilters(cleared);
    onFilterChange?.(cleared);
  }, [onFilterChange]);

  const hasActiveFilters =
    filters.status !== 'all' ||
    filters.priority !== 'all' ||
    filters.assignee !== 'all' ||
    filters.service !== 'all' ||
    filters.serviceType !== 'all';

  // Accessible label helpers
  const buttonLabel = showFilters ? 'Hide filters' : 'Show filters';

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search
            className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            placeholder="Search bugs..."
            value={filters.search}
            onChange={(e) => handleFilterChange('search', e.target.value)}
            className="pl-9"
            aria-label="Search bugs"
            data-testid="input-search-bugs"
          />
        </div>
        <Button
          variant={showFilters ? 'secondary' : 'outline'}
          size="default"
          onClick={() => setShowFilters((v) => !v)}
          aria-label={buttonLabel}
          role="button"
          data-testid="button-toggle-filters"
        >
          <Filter className="h-4 w-4 mr-2" aria-hidden="true" />
          Filters
          {hasActiveFilters && (
            <span
              className="ml-2 h-2 w-2 rounded-full bg-primary"
              aria-label="Active filters"
            />
          )}
        </Button>
        {hasActiveFilters && (
          <Button
            variant="ghost"
            size="icon"
            onClick={clearFilters}
            aria-label="Clear all filters"
            role="button"
            data-testid="button-clear-filters"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        )}
      </div>

      {showFilters && (
        <Card className="p-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {/* Status Filter */}
            <div className="space-y-2">
              <label htmlFor="select-status" className="text-sm font-medium">
                Status
              </label>
              <Select
                value={filters.status}
                onValueChange={(value) => handleFilterChange('status', value)}
              >
                <SelectTrigger
                  id="select-status"
                  data-testid="select-status"
                  aria-label="Select status"
                >
                  <SelectValue />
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
              <label htmlFor="select-priority" className="text-sm font-medium">
                Priority
              </label>
              <Select
                value={filters.priority}
                onValueChange={(value) => handleFilterChange('priority', value)}
              >
                <SelectTrigger
                  id="select-priority"
                  data-testid="select-priority"
                  aria-label="Select priority"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Priorities</SelectItem>
                  <SelectItem value="critical">Critical</SelectItem>
                  <SelectItem value="high">High</SelectItem>
                  <SelectItem value="medium">Medium</SelectItem>
                  <SelectItem value="low">Low</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {/* Assignee Filter */}
            <div className="space-y-2">
              <label htmlFor="select-assignee" className="text-sm font-medium">
                Assignee
              </label>
              <Select
                value={filters.assignee}
                onValueChange={(value) => handleFilterChange('assignee', value)}
              >
                <SelectTrigger
                  id="select-assignee"
                  data-testid="select-assignee"
                  aria-label="Select assignee"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Assignees</SelectItem>
                  <SelectItem value="me">Assigned to me</SelectItem>
                  <SelectItem value="unassigned">Unassigned</SelectItem>
                  <SelectItem value="sarah">Sarah Chen</SelectItem>
                  <SelectItem value="mike">Mike Johnson</SelectItem>
                  <SelectItem value="emma">Emma Davis</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {/* Service Filter */}
            <div className="space-y-2">
              <label htmlFor="select-service" className="text-sm font-medium">
                Service
              </label>
              <Select
                value={filters.service}
                onValueChange={(value) => handleFilterChange('service', value)}
              >
                <SelectTrigger
                  id="select-service"
                  data-testid="select-service"
                  aria-label="Select service"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Services</SelectItem>
                  <SelectItem value="be">BE</SelectItem>
                  <SelectItem value="fe">FE</SelectItem>
                  <SelectItem value="web-app">Web App</SelectItem>
                  <SelectItem value="mobile-app">Mobile App</SelectItem>
                  <SelectItem value="admin-panel">Admin Panel</SelectItem>
                  <SelectItem value="integration">Integration</SelectItem>
                  <SelectItem value="portal">Portal</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {/* Service Type Filter */}
            <div className="space-y-2">
              <label
                htmlFor="select-service-type"
                className="text-sm font-medium"
              >
                Service Type
              </label>
              <Select
                value={filters.serviceType}
                onValueChange={(value) =>
                  handleFilterChange('serviceType', value)
                }
              >
                <SelectTrigger
                  id="select-service-type"
                  data-testid="select-service-type"
                  aria-label="Select service type"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Service Types</SelectItem>
                  <SelectItem value="mobile">Mobile</SelectItem>
                  <SelectItem value="web">Web</SelectItem>
                  <SelectItem value="api">API</SelectItem>
                  <SelectItem value="backend">Backend</SelectItem>
                  <SelectItem value="frontend">Frontend</SelectItem>
                  <SelectItem value="desktop">Desktop</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}

import { useState, useCallback, useEffect, useMemo } from 'react';
import { debounce } from '@/utils/debounce';
import { sanitizeString } from '@/utils/sanitizeInput';
import {
  normalizeStatusValue,
  normalizePriorityValue,
  normalizeSeverityValue,
  normalizeServiceValue,
  normalizeServiceTypeValue,
  sanitizeEnvironmentOption,
} from '@shared/normalizers';

export interface AdvancedFilterState {
  search: string;
  status: string[];
  priority: string[];
  severity: string[];
  environment: string[];
  service: string[];
  serviceType: string[];
  assigneeId: string[];
  reporterId: string[];
  projectName: string[];
  tags: string[];
  dateFrom: Date | undefined;
  dateTo: Date | undefined;
  myBugsOnly: boolean;
  [key: string]: any; // Allow dynamic custom parameter fields
}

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

/**
 * Hook for managing filter state with debouncing and sanitization
 */
export function useFilterState(
  filters: AdvancedFilterState,
  onFilterChange: (_filters: AdvancedFilterState) => void,
  onSearch?: (_searchTerm: string) => void
) {
  const [searchTerm, setSearchTerm] = useState(filters.search || '');

  // Debounced search to reduce API calls (300ms delay)
  const debouncedSearch = useMemo(
    () =>
      debounce((value: string) => {
        const sanitized = sanitizeString(value, 200);
        onFilterChange({ ...filters, search: sanitized });
        onSearch?.(sanitized);
      }, 300),
    [filters, onFilterChange, onSearch]
  );

  const handleSearchChange = useCallback(
    (value: string) => {
      setSearchTerm(value);
      debouncedSearch(value);
    },
    [debouncedSearch]
  );

  const normalizeFilterValue = useCallback(
    (key: keyof AdvancedFilterState, value: string): string => {
      const sanitized = sanitizeString(value, 200);

      switch (key) {
        case 'status':
          return normalizeStatusValue(sanitized) ?? sanitized;
        case 'priority':
          return normalizePriorityValue(sanitized) ?? sanitized;
        case 'severity':
          return normalizeSeverityValue(sanitized) ?? sanitized;
        case 'environment':
          return sanitizeEnvironmentOption(sanitized) ?? sanitized;
        case 'service':
          return normalizeServiceTypeValue(sanitized) ?? sanitized;
        case 'serviceType':
          return normalizeServiceValue(sanitized) ?? sanitized;
        case 'assigneeId':
        case 'reporterId':
        case 'projectName':
        case 'tags':
          return sanitized;
        default:
          return sanitized;
      }
    },
    []
  );

  const handleMultiSelectChange = useCallback(
    (key: keyof AdvancedFilterState, value: string) => {
      const currentValues = (filters[key] as string[]) || [];
      const normalizedValue = normalizeFilterValue(key, value);
      const newValues = currentValues.includes(normalizedValue)
        ? currentValues.filter((v) => v !== normalizedValue)
        : [...currentValues, normalizedValue];
      onFilterChange({ ...filters, [key]: newValues });
    },
    [filters, onFilterChange, normalizeFilterValue]
  );

  const handleSingleValueChange = useCallback(
    (key: keyof AdvancedFilterState, value: any) => {
      onFilterChange({ ...filters, [key]: value });
    },
    [filters, onFilterChange]
  );

  const clearAllFilters = useCallback(() => {
    setSearchTerm('');
    onFilterChange(DEFAULT_FILTERS);
  }, [onFilterChange]);

  const activeFilterCount = useMemo(
    () =>
      Object.entries(filters).filter(([key, value]) => {
        if (key === 'search') return false;
        if (Array.isArray(value)) return value.length > 0;
        if (key === 'myBugsOnly') return value === true;
        if (key === 'dateFrom' || key === 'dateTo') return value !== undefined;
        return false;
      }).length,
    [filters]
  );

  // Sync searchTerm with filters prop when it changes externally
  useEffect(() => {
    setSearchTerm(filters.search || '');
  }, [filters.search]);

  return {
    searchTerm,
    handleSearchChange,
    handleMultiSelectChange,
    handleSingleValueChange,
    clearAllFilters,
    activeFilterCount,
  };
}

export { DEFAULT_FILTERS };

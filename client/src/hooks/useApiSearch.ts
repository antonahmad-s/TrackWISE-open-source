import { useState, useMemo } from 'react';
import type { ApiSection, HttpMethod } from '@/types/api-docs';

/**
 * Hook for searching and filtering API endpoints
 * Provides real-time filtering by search query, HTTP method, and auth status
 *
 * @param sections - Array of API sections to search/filter
 * @returns Object with filtered sections, filter states, and setters
 *
 * @example
 * ```tsx
 * const { filteredSections, totalResults, searchQuery, setSearchQuery }
 *   = useApiSearch(API_SECTIONS);
 *
 * <Input value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} />
 * <p>Found {totalResults} endpoints</p>
 * ```
 */
export function useApiSearch(sections: ApiSection[]) {
  const [searchQuery, setSearchQuery] = useState('');
  const [methodFilter, setMethodFilter] = useState<string>('all');
  const [authFilter, setAuthFilter] = useState<string>('all');

  const filteredSections = useMemo(() => {
    // No filters active - return all sections
    if (!searchQuery && methodFilter === 'all' && authFilter === 'all') {
      return sections;
    }

    const query = searchQuery.toLowerCase();

    return sections
      .map((section) => ({
        ...section,
        endpoints: section.endpoints.filter((endpoint) => {
          // Method filter
          if (methodFilter !== 'all' && endpoint.method !== methodFilter) {
            return false;
          }

          // Auth filter
          if (authFilter === 'auth' && !endpoint.auth) return false;
          if (authFilter === 'public' && endpoint.auth) return false;

          // Search filter (matches path, description, or method)
          if (query) {
            const matchesPath = endpoint.path.toLowerCase().includes(query);
            const matchesDescription = endpoint.description
              .toLowerCase()
              .includes(query);
            const matchesMethod = endpoint.method.toLowerCase().includes(query);

            return matchesPath || matchesDescription || matchesMethod;
          }

          return true;
        }),
      }))
      .filter((section) => section.endpoints.length > 0); // Remove empty sections
  }, [sections, searchQuery, methodFilter, authFilter]);

  // Calculate total results across all filtered sections
  const totalResults = useMemo(
    () =>
      filteredSections.reduce(
        (sum, section) => sum + section.endpoints.length,
        0
      ),
    [filteredSections]
  );

  return {
    searchQuery,
    setSearchQuery,
    methodFilter,
    setMethodFilter,
    authFilter,
    setAuthFilter,
    filteredSections,
    totalResults,
  };
}

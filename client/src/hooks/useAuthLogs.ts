import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { api } from '@/lib/api';
import type { AuthLog, AuthLogFilters, AuthLogStats } from '@/types/auth';

/**
 * React Query hook for fetching authentication logs with server-side filtering
 *
 * @param filters - Filter parameters for logs query
 * @returns React Query result with logs data, loading state, and error
 *
 * @example
 * ```tsx
 * const filters = { action: 'login', success: false, search: 'admin' };
 * const { data: logs, isLoading, error } = useAuthLogs(filters);
 * ```
 */
export function useAuthLogs(filters: AuthLogFilters) {
  return useQuery({
    queryKey: ['auth-logs', filters],
    queryFn: async () => {
      const params: Record<string, string | number | boolean> = {
        limit: 100,
      };

      // Server-side filtering
      if (filters.action && filters.action !== 'all') {
        params.action = filters.action;
      }
      if (filters.success !== undefined) {
        params.success = filters.success;
      }
      if (filters.search) {
        params.search = filters.search;
      }

      // Call API (params type assertion needed due to API signature)
      const response = await api.getAuthLogs(
        params as Parameters<typeof api.getAuthLogs>[0]
      );

      if (!response.success) {
        throw new Error(
          Array.isArray(response.errors)
            ? response.errors.join(', ')
            : 'Failed to load authentication logs'
        );
      }

      return response.data as AuthLog[];
    },
    staleTime: 30000, // Consider data fresh for 30 seconds
    gcTime: 300000, // Keep in cache for 5 minutes (formerly cacheTime)
    refetchOnWindowFocus: true, // Refetch when user returns to tab
    retry: 2, // Retry failed requests twice
  });
}

/**
 * Hook to calculate statistics from authentication logs
 * Memoized to prevent recalculation on every render
 *
 * @param logs - Array of authentication logs
 * @returns Calculated statistics (total, successful, failed, success rate)
 *
 * @example
 * ```tsx
 * const { data: logs = [] } = useAuthLogs(filters);
 * const stats = useAuthLogStats(logs);
 * // stats = { total: 100, successful: 95, failed: 5, successRate: 95 }
 * ```
 */
export function useAuthLogStats(logs: AuthLog[]): AuthLogStats {
  return useMemo(() => {
    const total = logs.length;
    const successful = logs.filter((l) => l.success).length;
    const failed = total - successful;
    const successRate = total > 0 ? (successful / total) * 100 : 0;

    return {
      total,
      successful,
      failed,
      successRate,
    };
  }, [logs]);
}

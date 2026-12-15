import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

/**
 * Hook to fetch parameter options and stats
 * Used for Dashboard dynamic cards and filters
 */
export function useParameterOptions(field: string) {
  return useQuery({
    queryKey: ['parameter-options', field],
    queryFn: async () => {
      const response = await api.getParameterOptions(field);
      if (!response.success) {
        throw new Error(
          response.message || 'Failed to fetch parameter options'
        );
      }
      return response.data || [];
    },
    staleTime: 5 * 60 * 1000, // Cache for 5 minutes
    refetchOnMount: false,
    refetchOnWindowFocus: false,
  });
}

/**
 * Hook to fetch all system parameters
 * Returns status, priority, severity options with metadata
 */
export function useSystemParameters() {
  return useQuery({
    queryKey: ['system-parameters'],
    queryFn: async () => {
      const response = await api.getParameters();
      if (!response.success) {
        throw new Error(response.message || 'Failed to fetch parameters');
      }

      const params = response.data || [];

      // Extract system fields
      const systemParams = params.filter((p: any) => p.isSystemField === 1);

      return {
        status: systemParams.find((p: any) => p.field === 'status'),
        priority: systemParams.find((p: any) => p.field === 'priority'),
        severity: systemParams.find((p: any) => p.field === 'severity'),
        environment: systemParams.find((p: any) => p.field === 'environment'),
        all: systemParams,
      };
    },
    staleTime: 5 * 60 * 1000,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
  });
}

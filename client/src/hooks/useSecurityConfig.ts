import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useSecurityConfigStore } from '@/stores/useSecurityConfigStore';
import { securityConfigSchema } from '@/schemas/securityConfigSchema';
import { api } from '@/lib/api';
import { useToast } from '@/hooks/use-toast';
import { useEffect } from 'react';
import type { SecurityConfig } from '@/schemas/securityConfigSchema';

export function useSecurityConfig() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { setConfig, config, updateField, reset, hasChanges } =
    useSecurityConfigStore();

  // Fetch settings with stale-while-revalidate
  const query = useQuery({
    queryKey: ['security-settings'],
    queryFn: async () => {
      console.log('[SecurityConfig] Fetching security configuration...');
      const response = await api.getSecurityConfig();

      console.log('[SecurityConfig] API response:', {
        success: response.success,
        hasData: !!response.data,
        data: response.data,
      });

      if (!response.success) {
        const errorMsg = Array.isArray(response.errors)
          ? response.errors.join(', ')
          : response.errors || 'Failed to load settings';
        console.error('[SecurityConfig] API error:', errorMsg);
        throw new Error(errorMsg);
      }

      // Runtime validation with Zod
      try {
        const validated = securityConfigSchema.parse(response.data);
        console.log('[SecurityConfig] Validated data:', validated);
        return validated;
      } catch (validationError) {
        console.error('[SecurityConfig] Validation error:', validationError);
        throw validationError;
      }
    },
    staleTime: 60000,
    gcTime: 300000, // 5 minutes cache
  });

  // Sync query data to store (FIXED: useEffect instead of useMemo)
  useEffect(() => {
    if (query.data) {
      setConfig(query.data);
    }
  }, [query.data, setConfig]);

  // Optimistic mutation with rollback
  const saveMutation = useMutation({
    mutationFn: async (newConfig: SecurityConfig) => {
      // Client-side validation before sending
      const validated = securityConfigSchema.parse(newConfig);

      const response = await api.updateSecurityConfig(validated);
      if (!response.success) {
        throw new Error(response.message || 'Failed to save settings');
      }
      return validated;
    },

    onMutate: async (newConfig) => {
      // Cancel outgoing refetches to prevent race conditions
      await queryClient.cancelQueries({ queryKey: ['security-settings'] });

      // Snapshot previous value for rollback
      const previousConfig = queryClient.getQueryData<SecurityConfig>([
        'security-settings',
      ]);

      // Optimistically update cache
      queryClient.setQueryData(['security-settings'], newConfig);

      return { previousConfig };
    },

    onSuccess: (data) => {
      toast({
        title: 'Settings Saved',
        description: 'Security settings updated successfully.',
      });
      setConfig(data); // Sync store with server response
    },

    onError: (error: Error, _newConfig, context) => {
      // Rollback on error
      if (context?.previousConfig) {
        queryClient.setQueryData(['security-settings'], context.previousConfig);
        useSecurityConfigStore.getState().rollback();
      }

      toast({
        title: 'Save Failed',
        description: error.message,
        variant: 'destructive',
      });
    },

    onSettled: () => {
      // Always refetch to ensure consistency
      queryClient.invalidateQueries({ queryKey: ['security-settings'] });
    },
  });

  return {
    config,
    isLoading: query.isLoading,
    error: query.error,
    hasChanges,
    updateField,
    reset,
    save: () => config && saveMutation.mutate(config),
    isSaving: saveMutation.isPending,
  };
}

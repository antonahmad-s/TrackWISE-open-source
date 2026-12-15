// hooks/useBugFormData.ts
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { api } from '@/lib/api';
import type { User } from '../../../shared/schema';

interface BugFormOptions {
  priority: string[];

  severity: string[];

  environment: string[];

  projectName: string[];

  service: string[];
}

interface UseBugFormDataReturn {
  options: BugFormOptions;
  users: User[];
  isLoading: boolean;
  error: Error | null;
}

const extractOptionValues = (options: unknown[] | undefined): string[] => {
  if (!Array.isArray(options)) return [];

  return options
    .map((option) => {
      if (typeof option === 'string') {
        return option.trim();
      }
      if (option && typeof option === 'object') {
        const opt = option as { value?: unknown; label?: unknown };
        const value =
          typeof opt.value === 'string'
            ? opt.value.trim()
            : typeof opt.label === 'string'
            ? opt.label.trim()
            : '';
        return value;
      }
      return '';
    })
    .filter((value) => Boolean(value));
};

// ✅ Consolidated query options for parallel fetching
const bugFormQueryOptions = {
  users: {
    queryKey: ['users'] as const,
    queryFn: () => api.getUsers(),
    staleTime: 5 * 60 * 1000,
    select: (data: { data?: User[] }) => data.data ?? [],
  },
  parameterOptions: (paramName: string) => ({
    queryKey: ['parameter-options', paramName] as const,
    queryFn: () => api.getParameterOptions(paramName),
    staleTime: 10 * 60 * 1000,
    select: (data: { data?: { options?: unknown[] } }) =>
      extractOptionValues(data.data?.options),
  }),
};

export function useBugFormData(): UseBugFormDataReturn {
  // ✅ Parallel queries with proper error handling
  const usersQuery = useQuery(bugFormQueryOptions.users);

  const priorityQuery = useQuery(
    bugFormQueryOptions.parameterOptions('priority')
  );
  const severityQuery = useQuery(
    bugFormQueryOptions.parameterOptions('severity')
  );
  const environmentQuery = useQuery(
    bugFormQueryOptions.parameterOptions('environment')
  );
  const projectNameQuery = useQuery(
    bugFormQueryOptions.parameterOptions('projectName')
  );
  const serviceQuery = useQuery(
    bugFormQueryOptions.parameterOptions('service')
  );

  // ✅ Single memoization point
  const options = useMemo<BugFormOptions>(
    () => ({
      priority: priorityQuery.data ?? [],
      severity: severityQuery.data ?? [],
      environment: environmentQuery.data ?? [],
      projectName: projectNameQuery.data ?? [],
      service: serviceQuery.data ?? [],
    }),
    [
      priorityQuery.data,
      severityQuery.data,
      environmentQuery.data,
      projectNameQuery.data,
      serviceQuery.data,
    ]
  );

  const isLoading =
    usersQuery.isLoading ||
    priorityQuery.isLoading ||
    severityQuery.isLoading ||
    environmentQuery.isLoading ||
    projectNameQuery.isLoading ||
    serviceQuery.isLoading;

  const error =
    usersQuery.error ||
    priorityQuery.error ||
    severityQuery.error ||
    environmentQuery.error ||
    projectNameQuery.error ||
    serviceQuery.error;

  return {
    options,
    users: usersQuery.data ?? [],
    isLoading,
    error: error as Error | null,
  };
}

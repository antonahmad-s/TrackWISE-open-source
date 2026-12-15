/**
 * useReportData Hook
 * Handles data fetching and processing for Reports page
 */

import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, type BugWithRelations } from '@/lib/api';
import type { User } from '@shared/schema';
import {
  normalizeStatusValue,
  normalizePriorityValue,
  normalizeSeverityValue,
  uniqueValues,
} from '@shared/normalizers';
import { extractOptionValues } from '../utils/dataProcessing';

export function useReportData(canAccessReports: boolean) {
  // Fetch all bugs
  const { data: bugsResponse, isLoading: bugsLoading } = useQuery<
    BugWithRelations[]
  >({
    queryKey: ['/api/bugs'],
    queryFn: async () => {
      const response = await api.getBugs();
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

  // Fetch custom parameters
  const { data: parametersData } = useQuery({
    queryKey: ['bug-parameters'],
    queryFn: () => api.getParameters(),
    enabled: canAccessReports,
    staleTime: 5 * 60 * 1000,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
  });

  // Process bugs data
  const bugs = useMemo(() => {
    if (!bugsResponse || !Array.isArray(bugsResponse)) return [];
    return bugsResponse;
  }, [bugsResponse]);

  // Process users data
  const users = useMemo(() => {
    if (!usersResponse || !Array.isArray(usersResponse)) return [];
    return usersResponse;
  }, [usersResponse]);

  // Filter custom parameters
  const customParameters = useMemo(() => {
    if (!parametersData?.data) return [];
    return parametersData.data.filter(
      (p: any) => (p.isActive === 1 || p.isActive === true) && p.field
    );
  }, [parametersData]);

  // Extract filter options
  const statusOptions = useMemo(() => {
    const statusParam = parametersData?.data?.find(
      (p: any) => p.field === 'status'
    );
    const options = extractOptionValues(statusParam?.options);
    return options.length > 0
      ? uniqueValues(options.map(normalizeStatusValue))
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
    const options = extractOptionValues(priorityParam?.options);
    return options.length > 0
      ? uniqueValues(options.map(normalizePriorityValue))
      : ['blocker', 'critical', 'high', 'medium', 'low'];
  }, [parametersData]);

  const severityOptions = useMemo(() => {
    const severityParam = parametersData?.data?.find(
      (p: any) => p.field === 'severity'
    );
    const options = extractOptionValues(severityParam?.options);
    return options.length > 0
      ? uniqueValues(options.map(normalizeSeverityValue))
      : ['critical', 'major', 'minor', 'trivial'];
  }, [parametersData]);

  const environmentOptions = useMemo(() => {
    const envParam = parametersData?.data?.find(
      (p: any) => p.field === 'environment'
    );
    return extractOptionValues(envParam?.options);
  }, [parametersData]);

  const serviceOptions = useMemo(() => {
    const serviceParam = parametersData?.data?.find(
      (p: any) => p.field === 'service'
    );
    return extractOptionValues(serviceParam?.options).filter(Boolean);
  }, [parametersData]);

  const projectOptions = useMemo(() => {
    const projectParam = parametersData?.data?.find(
      (p: any) => p.field === 'projectName'
    );
    return extractOptionValues(projectParam?.options);
  }, [parametersData]);

  return {
    bugs,
    users,
    customParameters,
    isLoading: bugsLoading || usersLoading,
    statusOptions,
    priorityOptions,
    severityOptions,
    environmentOptions,
    serviceOptions,
    projectOptions,
  };
}

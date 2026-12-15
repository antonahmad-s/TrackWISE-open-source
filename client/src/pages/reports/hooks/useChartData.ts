/**
 * useChartData Hook
 * Calculates chart data from filtered bugs
 */

import { useMemo } from 'react';
import type { BugWithRelations } from '@/lib/api';
import type { User } from '@shared/schema';
import { formatStatusLabel, formatPriorityLabel } from '@shared/normalizers';
import { pickCanonicalValue } from '../utils/dataProcessing';

export function useChartData(
  filteredBugs: BugWithRelations[],
  users: User[],
  statusOptions: string[],
  priorityOptions: string[]
) {
  // Bugs by Status
  const bugsByStatusData = useMemo(() => {
    const statusCounts: Record<string, { name: string; value: number }> = {};

    filteredBugs.forEach((bug) => {
      const canonicalStatus = pickCanonicalValue(bug.status, statusOptions);
      const name = formatStatusLabel(canonicalStatus || bug.status || '');
      const key = name.toLowerCase();

      if (!statusCounts[key]) {
        statusCounts[key] = { name, value: 0 };
      }
      statusCounts[key].value += 1;
    });

    return Object.values(statusCounts);
  }, [filteredBugs, statusOptions]);

  // Bugs by Priority
  const bugsByPriorityData = useMemo(() => {
    const priorityCounts: Record<string, number> = {
      blocker: 0,
      critical: 0,
      high: 0,
      medium: 0,
      low: 0,
    };

    filteredBugs.forEach((bug) => {
      const priority = bug.priority?.toLowerCase() || 'low';
      priorityCounts[priority] = (priorityCounts[priority] || 0) + 1;
    });

    return Object.entries(priorityCounts).map(([name, count]) => ({
      name: formatPriorityLabel(name),
      count,
    }));
  }, [filteredBugs]);

  // Bugs by User (Assignee)
  const bugsByUserData = useMemo(() => {
    const userCounts: Record<string, number> = {};

    filteredBugs.forEach((bug) => {
      const userName =
        users.find((u) => u.id === bug.assignee?.id)?.fullName || 'Unassigned';
      userCounts[userName] = (userCounts[userName] || 0) + 1;
    });

    return Object.entries(userCounts)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10); // Top 10 users
  }, [filteredBugs, users]);

  // Bugs by Project
  const bugsByProjectData = useMemo(() => {
    const projectCounts: Record<string, number> = {};

    filteredBugs.forEach((bug) => {
      const project = bug.projectName || 'No Project';
      projectCounts[project] = (projectCounts[project] || 0) + 1;
    });

    return Object.entries(projectCounts)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);
  }, [filteredBugs]);

  return {
    bugsByStatusData,
    bugsByPriorityData,
    bugsByUserData,
    bugsByProjectData,
  };
}

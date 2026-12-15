/**
 * useReportExport Hook
 * Handles CSV and JSON export functionality
 */

import { useCallback } from 'react';
import type { BugWithRelations } from '@/lib/api';
import { formatDateTime } from '@/lib/date';

export function useReportExport(
  filteredBugs: BugWithRelations[],
  allowExport: boolean
) {
  const handleExportCSV = useCallback(() => {
    if (!allowExport) return;

    const headers = [
      'Bug ID',
      'Title',
      'Status',
      'Priority',
      'Severity',
      'Environment',
      'Service',
      'Project',
      'Assignee',
      'Reporter',
      'Created',
      'Updated',
    ];

    const rows = filteredBugs.map((bug) => [
      bug.bugNumber || bug.id,
      `"${bug.title.replace(/"/g, '""')}"`, // Escape quotes
      bug.status,
      bug.priority,
      bug.severity,
      bug.environment || '',
      bug.service || '',
      bug.projectName || '',
      bug.assignee?.name || 'Unassigned',
      bug.reporter?.name || '',
      formatDateTime(bug.createdAt, 'dd-MM-yyyy HH:mm'),
      formatDateTime(bug.updatedAt, 'dd-MM-yyyy HH:mm'),
    ]);

    const csvContent = [
      headers.join(','),
      ...rows.map((row) => row.join(',')),
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);

    link.setAttribute('href', url);
    link.setAttribute(
      'download',
      `bugs-report-${new Date().toISOString().split('T')[0]}.csv`
    );
    link.style.visibility = 'hidden';

    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }, [filteredBugs, allowExport]);

  const handleExportJSON = useCallback(() => {
    if (!allowExport) return;

    const exportData = filteredBugs.map((bug) => ({
      id: bug.bugNumber || bug.id,
      title: bug.title,
      description: bug.description,
      status: bug.status,
      priority: bug.priority,
      severity: bug.severity,
      environment: bug.environment,
      service: bug.service,
      projectName: bug.projectName,
      assignee: bug.assignee?.name || null,
      reporter: bug.reporter?.name || null,
      createdAt: bug.createdAt,
      updatedAt: bug.updatedAt,
      customFields: bug.customFields,
    }));

    const jsonContent = JSON.stringify(exportData, null, 2);
    const blob = new Blob([jsonContent], { type: 'application/json' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);

    link.setAttribute('href', url);
    link.setAttribute(
      'download',
      `bugs-report-${new Date().toISOString().split('T')[0]}.json`
    );
    link.style.visibility = 'hidden';

    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }, [filteredBugs, allowExport]);

  return {
    handleExportCSV,
    handleExportJSON,
    canExport: allowExport,
  };
}

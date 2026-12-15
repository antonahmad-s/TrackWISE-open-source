import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { StatusBadge } from './StatusBadge';
import { PriorityBadge } from './PriorityBadge';
import { SeverityBadge } from './SeverityBadge';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Separator } from '@/components/ui/separator';
import { Eye } from 'lucide-react';
import type { BugWithRelations } from '@/lib/api';
import { cn } from '@/lib/utils';
import { formatDateTime } from '@/lib/date';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useMemo } from 'react';
import {
  getParameterDisplayValue,
  getParameterOptions,
} from '@shared/parameter-utils';

interface BugTableCardProps {
  bug: BugWithRelations;
  onClick?: () => void;
  className?: string;
}

// Helper to get display ID - prioritize sheetRowId from sheet imports
function getBugDisplayId(bug: BugWithRelations): string {
  const customFields = bug.customFields || {};
  const sheetRowId = customFields.sheetRowId || customFields.sheet_row_id;

  if (sheetRowId) {
    return String(sheetRowId);
  }

  return String(bug.bugNumber);
}

export function BugTableCard({ bug, onClick, className }: BugTableCardProps) {
  // Fetch parameters for dynamic display
  const { data: parametersData } = useQuery({
    queryKey: ['bug-parameters'],
    queryFn: () => api.getParameters(),
    staleTime: 5 * 60 * 1000, // 5 minutes
  });

  // Get service options for dynamic display
  const serviceOptions = useMemo(() => {
    return getParameterOptions(parametersData, 'service');
  }, [parametersData]);

  const formatServiceDisplay = (value: string | null | undefined) => {
    return getParameterDisplayValue(value, serviceOptions) || value || '';
  };

  const getInitials = (name?: string) => {
    if (!name) return '?';
    return name
      .split(' ')
      .map((n) => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2);
  };

  return (
    <Card
      className={cn(
        'p-4 hover:border-primary/50 transition-all duration-200 cursor-pointer',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
        'active:scale-[0.99]',
        'min-h-[48px]', // Minimum touch target
        className
      )}
      onClick={onClick}
      tabIndex={0}
      role="button"
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onClick?.();
        }
      }}
    >
      <div className="flex items-start justify-between mb-3 gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1.5 flex-wrap">
            <span className="text-xs font-mono text-muted-foreground shrink-0">
              BUG-{getBugDisplayId(bug)}
            </span>
            <StatusBadge status={bug.status} />
          </div>
          <h3 className="font-semibold text-sm leading-tight line-clamp-2 mb-2">
            {bug.title}
          </h3>
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="h-12 w-12 min-h-[48px] min-w-[48px] shrink-0"
          onClick={(e) => {
            e.stopPropagation();
            onClick?.();
          }}
          aria-label={`View details for bug ${getBugDisplayId(bug)}`}
        >
          <Eye className="h-5 w-5" />
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3 text-xs mb-3">
        <div className="flex items-center gap-1.5">
          <span className="text-muted-foreground shrink-0">Priority:</span>
          <PriorityBadge priority={bug.priority} className="shrink-0" />
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-muted-foreground shrink-0">Severity:</span>
          <SeverityBadge severity={bug.severity} className="shrink-0" />
        </div>
        {bug.projectName && (
          <div className="col-span-2 flex items-start gap-1.5">
            <span className="text-muted-foreground shrink-0">Project:</span>
            <span className="font-medium truncate">{bug.projectName}</span>
          </div>
        )}
        {bug.service && (
          <div className="col-span-2 flex items-start gap-1.5">
            <span className="text-muted-foreground shrink-0">Service:</span>
            <span className="truncate">
              {formatServiceDisplay(bug.service)}
            </span>
          </div>
        )}
        {bug.environment && (
          <div className="col-span-2 flex items-start gap-1.5">
            <span className="text-muted-foreground shrink-0">Environment:</span>
            <span className="truncate">{bug.environment}</span>
          </div>
        )}
      </div>

      <Separator className="my-3" />

      <div className="flex items-center justify-between text-xs text-muted-foreground gap-3">
        <span className="shrink-0">
          {formatDateTime(bug.createdAt, 'MMM d, yyyy')}
        </span>
        {bug.assignee && (
          <div className="flex items-center gap-1.5 min-w-0">
            <Avatar className="h-5 w-5 shrink-0">
              <AvatarFallback className="text-[10px]">
                {getInitials(bug.assignee.name)}
              </AvatarFallback>
            </Avatar>
            <span className="text-xs truncate">{bug.assignee.name}</span>
          </div>
        )}
      </div>
    </Card>
  );
}

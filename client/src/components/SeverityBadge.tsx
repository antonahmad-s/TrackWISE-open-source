import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

export type BugSeverity = 'unset' | 'critical' | 'major' | 'minor' | 'trivial';

interface SeverityBadgeProps {
  severity: BugSeverity;
  className?: string;
}

const severityConfig: Record<
  BugSeverity,
  { label: string; className: string }
> = {
  unset: {
    label: 'Unset',
    className:
      'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400 border-gray-300 dark:border-gray-700',
  },
  critical: {
    label: 'Critical',
    className:
      'bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-100 border-red-300 dark:border-red-800',
  },
  major: {
    label: 'Major',
    className:
      'bg-orange-100 text-orange-900 dark:bg-orange-950 dark:text-orange-100 border-orange-300 dark:border-orange-800',
  },
  minor: {
    label: 'Minor',
    className:
      'bg-yellow-100 text-yellow-900 dark:bg-yellow-950 dark:text-yellow-100 border-yellow-300 dark:border-yellow-800',
  },
  trivial: {
    label: 'Trivial',
    className:
      'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-100 border-slate-300 dark:border-slate-700',
  },
};

export function SeverityBadge({ severity, className }: SeverityBadgeProps) {
  const config = severityConfig[severity] || severityConfig.unset;

  return (
    <Badge
      variant="outline"
      className={cn(
        'font-medium text-xs rounded-full px-3 py-1',
        config.className,
        className
      )}
      data-testid={`badge-severity-${severity}`}
    >
      {config.label}
    </Badge>
  );
}

import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { AlertCircle, ArrowDown, ArrowUp, Minus } from 'lucide-react';

export type BugPriority = 'blocker' | 'critical' | 'high' | 'medium' | 'low';

interface PriorityBadgeProps {
  priority: BugPriority;
  showIcon?: boolean;
  className?: string;
}

const priorityConfig: Record<
  BugPriority,
  { label: string; className: string; icon: typeof AlertCircle }
> = {
  blocker: {
    label: 'Blocker',
    className:
      'bg-purple-100 text-purple-900 dark:bg-purple-950 dark:text-purple-100 border-purple-300 dark:border-purple-800',
    icon: AlertCircle,
  },
  critical: {
    label: 'Critical',
    className:
      'bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-100 border-red-300 dark:border-red-800',
    icon: AlertCircle,
  },
  high: {
    label: 'High',
    className:
      'bg-orange-100 text-orange-900 dark:bg-orange-950 dark:text-orange-100 border-orange-300 dark:border-orange-800',
    icon: ArrowUp,
  },
  medium: {
    label: 'Medium',
    className:
      'bg-yellow-100 text-yellow-900 dark:bg-yellow-950 dark:text-yellow-100 border-yellow-300 dark:border-yellow-800',
    icon: Minus,
  },
  low: {
    label: 'Low',
    className:
      'bg-green-100 text-green-900 dark:bg-green-950 dark:text-green-100 border-green-300 dark:border-green-800',
    icon: ArrowDown,
  },
};

export function PriorityBadge({
  priority,
  showIcon = false,
  className,
}: PriorityBadgeProps) {
  const config = priorityConfig[priority] || priorityConfig.medium;
  const Icon = config.icon;

  return (
    <Badge
      variant="outline"
      className={cn(
        'font-medium text-xs rounded-full px-3 py-1',
        config.className,
        className
      )}
      data-testid={`badge-priority-${priority}`}
    >
      {showIcon && <Icon className="h-3 w-3 mr-1" />}
      {config.label}
    </Badge>
  );
}

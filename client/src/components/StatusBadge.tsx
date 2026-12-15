import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

// Support both legacy and new status values
export type BugStatus = string;

interface StatusBadgeProps {
  status: BugStatus;
  className?: string;
}

// Status configuration with colors - now supports dynamic status values
const getStatusConfig = (
  status: string
): { label: string; className: string } => {
  const statusLower = status.toLowerCase().replace(/\s+/g, '_');

  // Map status to colors
  const colorMap: Record<string, string> = {
    // New status values
    open: 'bg-blue-100 text-blue-900 dark:bg-blue-950 dark:text-blue-100 border-blue-300 dark:border-blue-800',
    feedback:
      'bg-yellow-100 text-yellow-900 dark:bg-yellow-950 dark:text-yellow-100 border-yellow-300 dark:border-yellow-800',
    testing:
      'bg-purple-100 text-purple-900 dark:bg-purple-950 dark:text-purple-100 border-purple-300 dark:border-purple-800',
    dev_done:
      'bg-teal-100 text-teal-900 dark:bg-teal-950 dark:text-teal-100 border-teal-300 dark:border-teal-800',
    need_discussion:
      'bg-orange-100 text-orange-900 dark:bg-orange-950 dark:text-orange-100 border-orange-300 dark:border-orange-800',
    reject:
      'bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-100 border-red-300 dark:border-red-800',
    in_progress:
      'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-100 border-amber-300 dark:border-amber-800',
    improvement:
      'bg-indigo-100 text-indigo-900 dark:bg-indigo-950 dark:text-indigo-100 border-indigo-300 dark:border-indigo-800',
    duplicate:
      'bg-gray-100 text-gray-900 dark:bg-gray-800 dark:text-gray-100 border-gray-300 dark:border-gray-700',
    cant_reproduce:
      'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-100 border-slate-300 dark:border-slate-700',
    wont_fix:
      'bg-gray-100 text-gray-900 dark:bg-gray-800 dark:text-gray-100 border-gray-300 dark:border-gray-700',
    done: 'bg-green-100 text-green-900 dark:bg-green-950 dark:text-green-100 border-green-300 dark:border-green-800',
    // Legacy status values for backward compatibility
    new: 'bg-blue-100 text-blue-900 dark:bg-blue-950 dark:text-blue-100 border-blue-300 dark:border-blue-800',
    resolved:
      'bg-green-100 text-green-900 dark:bg-green-950 dark:text-green-100 border-green-300 dark:border-green-800',
    closed:
      'bg-gray-100 text-gray-900 dark:bg-gray-800 dark:text-gray-100 border-gray-300 dark:border-gray-700',
  };

  const className =
    colorMap[statusLower] ||
    'bg-gray-100 text-gray-900 dark:bg-gray-800 dark:text-gray-100 border-gray-300 dark:border-gray-700';

  return {
    label: status, // Use original status value (already formatted)
    className,
  };
};

export function StatusBadge({ status, className }: StatusBadgeProps) {
  const config = getStatusConfig(status);

  return (
    <Badge
      variant="outline"
      className={cn(
        'font-medium text-xs rounded-full px-3 py-1',
        config.className,
        className
      )}
      data-testid={`badge-status-${status}`}
    >
      {config.label}
    </Badge>
  );
}

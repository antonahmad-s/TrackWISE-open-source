import { memo } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import {
  Lock,
  LogIn,
  LogOut,
  RefreshCw,
  CheckCircle,
  XCircle,
  KeyRound,
} from 'lucide-react';
import type { AuthLog } from '@/types/auth';

interface AuthLogsListProps {
  logs: AuthLog[];
}

/**
 * Get icon component for authentication action type
 */
function getActionIcon(action: string) {
  const iconProps = { className: 'h-4 w-4', 'aria-hidden': true };

  switch (action) {
    case 'login':
      return <LogIn {...iconProps} />;
    case 'logout':
      return <LogOut {...iconProps} />;
    case 'token-refresh':
      return <RefreshCw {...iconProps} />;
    case 'password-reset':
      return <KeyRound {...iconProps} />;
    default:
      return <Lock {...iconProps} />;
  }
}

/**
 * Individual authentication log item with memoization
 * Only re-renders if the log ID changes (prevents unnecessary renders)
 */
const AuthLogItem = memo<{ log: AuthLog }>(
  ({ log }) => {
    return (
      <div
        className={`flex items-center gap-3 p-3 rounded-lg border transition-colors ${
          !log.success
            ? 'border-red-200 bg-red-50 dark:bg-red-900/10'
            : 'hover:bg-accent'
        }`}
        role="listitem"
      >
        {/* Status Icons */}
        <div className="flex items-center gap-2 flex-shrink-0">
          {getActionIcon(log.action)}
          {log.success ? (
            <CheckCircle
              className="h-5 w-5 text-green-500"
              aria-label="Success"
            />
          ) : (
            <XCircle className="h-5 w-5 text-red-500" aria-label="Failed" />
          )}
        </div>

        {/* Log Details */}
        <div className="flex-1 min-w-0">
          {/* User and Action */}
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-medium truncate">
              {log.userEmail || 'Unknown User'}
            </span>
            <Badge variant="outline">{log.action}</Badge>
            {!log.success && <Badge variant="destructive">Failed</Badge>}
          </div>

          {/* Metadata */}
          <div className="flex items-center gap-3 text-xs text-muted-foreground mt-1 flex-wrap">
            <span>IP: {log.ipAddress}</span>
            <time dateTime={log.createdAt}>
              {new Date(log.createdAt).toLocaleString()}
            </time>
            {log.failureReason && (
              <span className="text-red-600 font-medium">
                Reason: {log.failureReason}
              </span>
            )}
          </div>

          {/* User Agent (truncated) */}
          {log.userAgent && (
            <p
              className="text-xs text-muted-foreground mt-1 truncate"
              title={log.userAgent}
            >
              {log.userAgent}
            </p>
          )}
        </div>
      </div>
    );
  },
  (prevProps, nextProps) => {
    // Only re-render if log ID changed (log content is immutable)
    return prevProps.log.id === nextProps.log.id;
  }
);

AuthLogItem.displayName = 'AuthLogItem';

/**
 * Memoized list of authentication logs
 * Shows empty state when no logs are found
 */
export const AuthLogsList = memo<AuthLogsListProps>(
  ({ logs }) => {
    // Empty state
    if (logs.length === 0) {
      return (
        <Card>
          <CardContent className="py-12 text-center">
            <Lock className="h-12 w-12 mx-auto text-muted-foreground mb-3" />
            <p className="text-muted-foreground">No logs found</p>
            <p className="text-sm text-muted-foreground mt-1">
              Try adjusting your filters or search criteria
            </p>
          </CardContent>
        </Card>
      );
    }

    // Logs list
    return (
      <Card>
        <CardHeader>
          <CardTitle>Authentication Activity</CardTitle>
        </CardHeader>
        <CardContent>
          <div
            className="space-y-2"
            role="list"
            aria-label="Authentication logs"
          >
            {logs.map((log) => (
              <AuthLogItem key={log.id} log={log} />
            ))}
          </div>
        </CardContent>
      </Card>
    );
  },
  (prevProps, nextProps) => {
    // Only re-render if logs array reference changed
    // React Query maintains referential equality when data hasn't changed
    return prevProps.logs === nextProps.logs;
  }
);

AuthLogsList.displayName = 'AuthLogsList';

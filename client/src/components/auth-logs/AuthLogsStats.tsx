import { memo } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { CheckCircle, XCircle } from 'lucide-react';
import type { AuthLogStats } from '@/types/auth';

interface AuthLogsStatsProps {
  stats: AuthLogStats;
}

/**
 * Memoized stats display for authentication logs
 * Shows total attempts, successful logins, and failed attempts
 * Only re-renders when stats values change
 */
export const AuthLogsStats = memo<AuthLogsStatsProps>(
  ({ stats }) => {
    return (
      <div className="grid gap-4 md:grid-cols-3">
        {/* Total Attempts Card */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">
              Total Login Attempts
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.total}</div>
            <p className="text-xs text-muted-foreground">Last 24 hours</p>
          </CardContent>
        </Card>

        {/* Successful Logins Card */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium flex items-center gap-2">
              <CheckCircle
                className="h-4 w-4 text-green-500"
                aria-hidden="true"
              />
              Successful Logins
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-green-600">
              {stats.successful}
            </div>
            <p className="text-xs text-muted-foreground">
              {stats.successRate.toFixed(1)}% success rate
            </p>
          </CardContent>
        </Card>

        {/* Failed Attempts Card */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium flex items-center gap-2">
              <XCircle className="h-4 w-4 text-red-500" aria-hidden="true" />
              Failed Attempts
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-red-600">
              {stats.failed}
            </div>
            <p className="text-xs text-muted-foreground">
              {stats.failed > 10 ? 'Requires attention' : 'Normal levels'}
            </p>
          </CardContent>
        </Card>
      </div>
    );
  },
  (prevProps, nextProps) => {
    // Custom comparison function - only re-render if stats actually changed
    return (
      prevProps.stats.total === nextProps.stats.total &&
      prevProps.stats.successful === nextProps.stats.successful &&
      prevProps.stats.failed === nextProps.stats.failed &&
      prevProps.stats.successRate === nextProps.stats.successRate
    );
  }
);

AuthLogsStats.displayName = 'AuthLogsStats';

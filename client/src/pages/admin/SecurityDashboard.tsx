import { useState, useCallback } from 'react';
import { ErrorBoundary } from 'react-error-boundary';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Shield, AlertTriangle, Activity } from 'lucide-react';
import { useLocation } from 'wouter';
import { ROUTES } from '@/lib/routes';
import {
  useSecurityDashboard,
  useSecurityDashboardWebSocket,
} from '@/hooks/useSecurityDashboard';
import { ThreatLevelCard } from '@/components/dashboard/ThreatLevelCard';
import { StatsGrid } from '@/components/dashboard/StatsGrid';
import { RecentIncidentsList } from '@/components/dashboard/RecentIncidentsList';
import { QuickActions } from '@/components/dashboard/QuickActions';
import { DashboardSkeleton } from '@/components/dashboard/DashboardSkeleton';
import { useAnnounceAlerts } from '@/hooks/useAnnounceAlerts';

function ErrorFallback({ error }: { error: Error }) {
  return (
    <Alert variant="destructive">
      <AlertTriangle className="h-4 w-4" aria-hidden="true" />
      <AlertDescription>{error.message}</AlertDescription>
    </Alert>
  );
}

export default function SecurityDashboard() {
  const [, navigate] = useLocation();
  const [autoRefreshEnabled, setAutoRefreshEnabled] = useState(true);

  // React Query replaces all manual state management
  const { data, isLoading, error, refetch } = useSecurityDashboard();

  // WebSocket integration (updates React Query cache)
  const { isConnected } = useSecurityDashboardWebSocket();

  // ARIA announcements for screen readers
  useAnnounceAlerts(data?.recentAlerts || []);

  const handleRefresh = useCallback(() => {
    refetch();
  }, [refetch]);

  if (isLoading) {
    return <DashboardSkeleton />;
  }

  if (error) {
    console.error('[SecurityDashboard] Render error:', error);
    console.error('[SecurityDashboard] Error details:', {
      message: error instanceof Error ? error.message : 'Unknown error',
      stack: error instanceof Error ? error.stack : undefined,
    });
    return <ErrorFallback error={error as Error} />;
  }

  if (!data) {
    return (
      <Alert>
        <AlertDescription>No data available</AlertDescription>
      </Alert>
    );
  }

  return (
    <ErrorBoundary FallbackComponent={ErrorFallback}>
      <div className="space-y-6">
        {/* Screen reader announcements */}
        <div
          role="status"
          aria-live="polite"
          aria-atomic="true"
          className="sr-only"
        >
          {`Security dashboard loaded. ${data.stats.activeIncidents} active incidents. Threat level: ${data.threatLevel.level}`}
        </div>

        {/* Header */}
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div>
            <h1 className="text-3xl font-bold flex items-center gap-2">
              <Shield className="h-8 w-8" aria-hidden="true" />
              Security Dashboard
            </h1>
            <p className="text-muted-foreground mt-1">
              Monitor system security and threats
              {isConnected && (
                <span className="inline-flex items-center gap-1 ml-2">
                  <span
                    className="w-2 h-2 rounded-full bg-green-500"
                    aria-hidden="true"
                  />
                  <span className="text-xs">Live</span>
                </span>
              )}
            </p>
          </div>
          <div className="flex gap-2">
            <Button
              onClick={() => setAutoRefreshEnabled(!autoRefreshEnabled)}
              variant={autoRefreshEnabled ? 'default' : 'outline'}
              size="sm"
              aria-pressed={autoRefreshEnabled}
            >
              <Activity
                className={`h-4 w-4 mr-2 ${
                  autoRefreshEnabled ? 'animate-pulse' : ''
                }`}
                aria-hidden="true"
              />
              Auto-refresh: {autoRefreshEnabled ? 'ON' : 'OFF'}
            </Button>
            <Button onClick={handleRefresh} variant="outline">
              <Activity className="h-4 w-4 mr-2" aria-hidden="true" />
              Refresh
            </Button>
          </div>
        </div>

        {/* Threat Level Card */}
        <ThreatLevelCard threatLevel={data.threatLevel} />

        {/* Stats Grid */}
        <StatsGrid stats={data.stats} />

        {/* Recent Incidents */}
        <RecentIncidentsList
          incidents={data.recentIncidents}
          onViewAll={() => navigate(ROUTES.ADMIN.SECURITY.INCIDENTS)}
          onIncidentClick={(id) =>
            navigate(ROUTES.ADMIN.SECURITY.INCIDENT_DETAIL(id))
          }
        />

        {/* Quick Actions */}
        <QuickActions />
      </div>
    </ErrorBoundary>
  );
}

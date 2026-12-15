import { useEffect, useMemo } from 'react';
import { DashboardCard } from '@/components/DashboardCard';
import {
  Bug,
  CheckCircle2,
  AlertCircle,
  Clock,
  TrendingUp,
  Users,
  Loader2,
  PlayCircle,
  TestTube,
  XCircle,
  Circle,
  AlertTriangle,
  Info,
  MinusCircle,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { BugTable } from '@/components/BugTable';
import { type BugWithRelations } from '@/lib/api';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useToast } from '@/hooks/use-toast';
import { Skeleton } from '@/components/ui/skeleton';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { useAuth } from '@/contexts/AuthContext';
import { useSystemParameters } from '@/hooks/useParameterOptions';
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';

const getErrorMessage = (error: unknown): string | undefined => {
  if (!error) return undefined;
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  if (
    typeof error === 'object' &&
    error !== null &&
    'message' in error &&
    typeof (error as { message?: unknown }).message === 'string'
  ) {
    return (error as { message: string }).message;
  }
  return undefined;
};

export default function Dashboard() {
  const { isAuthenticated, checkAuth } = useAuth();
  const { toast } = useToast();

  // Fetch system parameters for dynamic cards
  const { data: systemParams, isLoading: paramsLoading } =
    useSystemParameters();

  // Fetch dashboard statistics
  const {
    data: stats,
    isLoading: statsLoading,
    error: statsError,
  } = useQuery({
    queryKey: ['/api/analytics/dashboard'],
    queryFn: async () => {
      const response = await api.getDashboardStats();
      if (!response.success) {
        throw new Error(response.message || 'Failed to fetch statistics');
      }
      return response.data!;
    },
    retry: 1,
    staleTime: 30000, // 30 seconds
    enabled: isAuthenticated,
  });

  // Fetch recent bugs (only 5 for dashboard)
  const {
    data: bugsData,
    isLoading: bugsLoading,
    error: bugsError,
  } = useQuery({
    queryKey: ['/api/bugs', { limit: 5 }],
    queryFn: async () => {
      const response = await api.getBugs({ limit: 5 });
      if (!response.success) {
        throw new Error(response.message || 'Failed to fetch bugs');
      }
      return response.data!;
    },
    retry: 1,
    staleTime: 30000,
    enabled: isAuthenticated,
  });

  const statsErrorMessage = getErrorMessage(statsError);
  const bugsErrorMessage = getErrorMessage(bugsError);

  useEffect(() => {
    if (!statsErrorMessage && !bugsErrorMessage) {
      return;
    }

    const description =
      statsErrorMessage || bugsErrorMessage || 'Failed to load data';

    toast({
      title: 'Error loading dashboard',
      description,
      variant: 'destructive',
    });

    if (description.toLowerCase().includes('auth')) {
      void checkAuth({ silent: true });
    }
  }, [statsErrorMessage, bugsErrorMessage, toast, checkAuth]);

  // Get recent bugs for table (already limited to 5 from API)
  const recentBugs: BugWithRelations[] = useMemo(() => {
    if (!bugsData) return [];
    const bugs = Array.isArray(bugsData)
      ? bugsData
      : (bugsData as any).data || [];
    return bugs; // Already limited to 5 from API
  }, [bugsData]);

  // Calculate bugs by priority data - DYNAMIC from parameters
  const bugsByPriorityData = useMemo(() => {
    if (!stats || !systemParams?.priority?.options) return [];

    return systemParams.priority.options.map((priorityValue: string) => {
      const count = (stats as any)[priorityValue.toLowerCase()] || 0;
      return {
        name: priorityValue.charAt(0).toUpperCase() + priorityValue.slice(1),
        count,
      };
    });
  }, [stats, systemParams]);

  // Get icon for status
  const getStatusIcon = (status: string) => {
    const statusLower = status.toLowerCase();
    if (statusLower === 'new') return Circle;
    if (statusLower === 'in_progress' || statusLower === 'in progress')
      return PlayCircle;
    if (statusLower === 'testing') return TestTube;
    if (statusLower === 'resolved') return CheckCircle2;
    if (statusLower === 'closed') return XCircle;
    return Bug;
  };

  // Get icon for priority
  const getPriorityIcon = (priority: string) => {
    const priorityLower = priority.toLowerCase();
    if (priorityLower === 'critical') return AlertCircle;
    if (priorityLower === 'high') return AlertTriangle;
    if (priorityLower === 'medium') return Info;
    if (priorityLower === 'low') return MinusCircle;
    return Bug;
  };

  // Get description for status
  const getStatusDescription = (status: string) => {
    const statusLower = status.toLowerCase();
    if (statusLower === 'new') return 'Not yet assigned';
    if (statusLower === 'in_progress' || statusLower === 'in progress')
      return 'Being worked on';
    if (statusLower === 'testing') return 'In QA testing';
    if (statusLower === 'resolved') return 'Successfully fixed';
    if (statusLower === 'closed') return 'Closed and archived';
    return status;
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Dashboard</h1>
        <p className="text-muted-foreground mt-1">
          Overview of bug tracking metrics and recent activity
        </p>
      </div>

      {/* Status Cards - Dynamic from bug_parameters */}
      {statsLoading || paramsLoading ? (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
          {[1, 2, 3, 4, 5].map((i) => (
            <Card key={i}>
              <CardHeader className="pb-2">
                <Skeleton className="h-4 w-24" />
              </CardHeader>
              <CardContent>
                <Skeleton className="h-8 w-16 mb-2" />
                <Skeleton className="h-3 w-32" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : statsError ? (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Error</AlertTitle>
          <AlertDescription>
            Failed to load statistics. Please try refreshing the page.
          </AlertDescription>
        </Alert>
      ) : stats && systemParams?.status ? (
        <>
          {/* Row 1: Status Breakdown */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
            {systemParams.status.options?.map((statusValue: string) => {
              const statusKey = statusValue.toLowerCase().replace(/\s+/g, '');
              const statusKeyUnderscore = statusValue
                .toLowerCase()
                .replace(/\s+/g, '_');
              const count =
                (stats as any)[statusKey] ||
                (stats as any)[statusKeyUnderscore] ||
                0;
              const StatusIcon = getStatusIcon(statusValue);

              return (
                <DashboardCard
                  key={statusValue}
                  title={statusValue
                    .split('_')
                    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
                    .join(' ')}
                  value={count}
                  icon={StatusIcon}
                  description={getStatusDescription(statusValue)}
                />
              );
            })}
          </div>

          {/* Row 2: Priority Breakdown */}
          {systemParams?.priority && (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
              {systemParams.priority.options?.map((priorityValue: string) => {
                const priorityKey = priorityValue.toLowerCase();
                const count = (stats as any)[priorityKey] || 0;
                const PriorityIcon = getPriorityIcon(priorityValue);

                return (
                  <DashboardCard
                    key={priorityValue}
                    title={
                      priorityValue.charAt(0).toUpperCase() +
                      priorityValue.slice(1)
                    }
                    value={count}
                    icon={PriorityIcon}
                    description={`${priorityValue} priority bugs`}
                  />
                );
              })}
            </div>
          )}
        </>
      ) : (
        /* Fallback to static cards if parameters not available */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <DashboardCard
            title="Total Bugs"
            value={stats?.totalBugs || 0}
            icon={Bug}
            description="All reported bugs"
          />
          <DashboardCard
            title="Resolved"
            value={stats?.resolved || 0}
            icon={CheckCircle2}
            description="Successfully fixed"
          />
          <DashboardCard
            title="Critical"
            value={stats?.critical || 0}
            icon={AlertCircle}
            description="Require immediate attention"
          />
          <DashboardCard
            title="In Progress"
            value={stats?.inProgress || 0}
            icon={Clock}
            description="Being worked on"
          />
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <TrendingUp className="h-5 w-5" />
              Bug Trends
            </CardTitle>
          </CardHeader>
          <CardContent>
            {statsLoading ? (
              <div className="h-[250px] flex items-center justify-center">
                <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={250}>
                <LineChart data={stats?.trends || []}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    className="stroke-border"
                  />
                  <XAxis dataKey="week" className="text-xs" />
                  <YAxis className="text-xs" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'hsl(var(--card))',
                      border: '1px solid hsl(var(--border))',
                      borderRadius: '6px',
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="opened"
                    stroke="hsl(var(--chart-4))"
                    strokeWidth={2}
                    name="Opened"
                  />
                  <Line
                    type="monotone"
                    dataKey="closed"
                    stroke="hsl(var(--chart-3))"
                    strokeWidth={2}
                    name="Closed"
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Users className="h-5 w-5" />
              Bugs by Priority
            </CardTitle>
          </CardHeader>
          <CardContent>
            {statsLoading ? (
              <div className="h-[250px] flex items-center justify-center">
                <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={250}>
                <BarChart data={bugsByPriorityData}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    className="stroke-border"
                  />
                  <XAxis dataKey="name" className="text-xs" />
                  <YAxis className="text-xs" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'hsl(var(--card))',
                      border: '1px solid hsl(var(--border))',
                      borderRadius: '6px',
                    }}
                  />
                  <Bar
                    dataKey="count"
                    fill="hsl(var(--primary))"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <TrendingUp className="h-5 w-5" />
              Bugs by Project
            </CardTitle>
          </CardHeader>
          <CardContent>
            {statsLoading ? (
              <div className="h-[250px] flex items-center justify-center">
                <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
              </div>
            ) : (stats?.projectBreakdown || []).length > 0 ? (
              <ResponsiveContainer width="100%" height={250}>
                <BarChart data={stats?.projectBreakdown || []}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    className="stroke-border"
                  />
                  <XAxis
                    dataKey="name"
                    className="text-xs"
                    angle={-45}
                    textAnchor="end"
                    height={80}
                  />
                  <YAxis className="text-xs" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'hsl(var(--card))',
                      border: '1px solid hsl(var(--border))',
                      borderRadius: '6px',
                    }}
                  />
                  <Bar
                    dataKey="count"
                    fill="hsl(var(--chart-2))"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-[250px] flex items-center justify-center text-muted-foreground">
                No project data available
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Recent Bug Reports</CardTitle>
        </CardHeader>
        <CardContent>
          {bugsLoading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-16 w-full" />
              ))}
            </div>
          ) : bugsError ? (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertTitle>Error</AlertTitle>
              <AlertDescription>Failed to load recent bugs.</AlertDescription>
            </Alert>
          ) : recentBugs.length > 0 ? (
            <BugTable bugs={recentBugs} />
          ) : (
            <div className="text-center py-8 text-muted-foreground">
              No bugs reported yet
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

import { useState, useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Lock, Search, Filter, XCircle } from 'lucide-react';
import { useLocation } from 'wouter';
import { useAuthLogs, useAuthLogStats } from '@/hooks/useAuthLogs';
import { useDebounce } from '@/hooks/useDebounce';
import { AuthLogsList } from '@/components/auth-logs/AuthLogsList';
import { AuthLogsStats } from '@/components/auth-logs/AuthLogsStats';
import { sanitizeSearchInput } from '@/types/auth';
import type { AuthLogFilters } from '@/types/auth';

function ErrorFallback({ error }: { error: Error }) {
  return (
    <Alert variant="destructive">
      <AlertDescription>{error.message}</AlertDescription>
    </Alert>
  );
}

function LoadingSkeleton() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="grid gap-4 md:grid-cols-3">
        {[1, 2, 3].map((i) => (
          <Card key={i}>
            <CardHeader className="pb-3">
              <div className="h-4 w-32 bg-gray-200 rounded" />
            </CardHeader>
            <CardContent>
              <div className="h-8 w-16 bg-gray-200 rounded mb-2" />
              <div className="h-3 w-24 bg-gray-200 rounded" />
            </CardContent>
          </Card>
        ))}
      </div>
      <Card>
        <CardContent className="p-6">
          <div className="space-y-3">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-20 bg-gray-200 rounded" />
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export default function AuthLogs() {
  const [, navigate] = useLocation();

  // Filter state
  const [actionFilter, setActionFilter] = useState<string>('all');
  const [showOnlyFailed, setShowOnlyFailed] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Debounce search to prevent excessive API calls (300ms delay)
  const debouncedSearch = useDebounce(sanitizeSearchInput(searchQuery), 300);

  // Build filters object
  const filters: AuthLogFilters = useMemo(
    () => ({
      action: actionFilter as AuthLogFilters['action'],
      success: showOnlyFailed ? false : undefined,
      search: debouncedSearch || undefined,
    }),
    [actionFilter, showOnlyFailed, debouncedSearch]
  );

  // Fetch logs with React Query (replaces useState + useEffect + loadLogs)
  const { data: logs = [], isLoading, error } = useAuthLogs(filters);

  // Calculate stats (memoized)
  const stats = useAuthLogStats(logs);

  if (isLoading) {
    return (
      <div className="space-y-6">
        <PageHeader navigate={navigate} />
        <LoadingSkeleton />
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-6">
        <PageHeader navigate={navigate} />
        <ErrorFallback error={error as Error} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-2">
            <Lock className="h-8 w-8" aria-hidden="true" />
            Authentication Logs
          </h1>
          <p className="text-muted-foreground mt-1">
            Monitor authentication activity and failed login attempts
          </p>
        </div>
        <Button onClick={() => navigate('/admin/security')} variant="outline">
          Back to Dashboard
        </Button>
      </div>

      {/* Stats - Extracted to sub-component */}
      <AuthLogsStats stats={stats} />

      {/* Filters */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <Filter className="h-5 w-5" aria-hidden="true" />
            Filters
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 md:grid-cols-3">
            {/* Search with debounce indicator */}
            <div className="space-y-2">
              <label htmlFor="search-input" className="text-sm font-medium">
                Search
              </label>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  id="search-input"
                  placeholder="Search by email or IP..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-9"
                  maxLength={100}
                  aria-label="Search authentication logs"
                />
                {searchQuery !== debouncedSearch && (
                  <div
                    className="absolute right-3 top-1/2 -translate-y-1/2"
                    role="status"
                    aria-live="polite"
                  >
                    <span className="animate-spin h-4 w-4 border-2 border-primary border-t-transparent rounded-full inline-block" />
                    <span className="sr-only">Searching...</span>
                  </div>
                )}
              </div>
            </div>

            {/* Action Filter */}
            <div className="space-y-2">
              <label htmlFor="action-filter" className="text-sm font-medium">
                Action Type
              </label>
              <Select value={actionFilter} onValueChange={setActionFilter}>
                <SelectTrigger id="action-filter">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Actions</SelectItem>
                  <SelectItem value="login">Login</SelectItem>
                  <SelectItem value="logout">Logout</SelectItem>
                  <SelectItem value="token-refresh">Token Refresh</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Success Filter */}
            <div className="space-y-2">
              <label htmlFor="status-filter" className="text-sm font-medium">
                Status
              </label>
              <div className="flex items-center h-10">
                <Button
                  id="status-filter"
                  variant={showOnlyFailed ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setShowOnlyFailed(!showOnlyFailed)}
                  aria-pressed={showOnlyFailed}
                >
                  <XCircle className="h-4 w-4 mr-2" />
                  Failed Only
                </Button>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Results count */}
      <div
        className="text-sm text-muted-foreground"
        role="status"
        aria-live="polite"
      >
        Showing {logs.length} log{logs.length !== 1 ? 's' : ''}
      </div>

      {/* Logs List - Extracted to sub-component */}
      <AuthLogsList logs={logs} />
    </div>
  );
}

function PageHeader({ navigate }: { navigate: (path: string) => void }) {
  return (
    <div className="flex items-center justify-between">
      <div>
        <h1 className="text-3xl font-bold flex items-center gap-2">
          <Lock className="h-8 w-8" aria-hidden="true" />
          Authentication Logs
        </h1>
      </div>
      <Button onClick={() => navigate('/admin/security')} variant="outline">
        Back
      </Button>
    </div>
  );
}

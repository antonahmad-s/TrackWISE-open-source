/**
 * Lazy-loaded Chart Components
 * Wraps chart components with React.lazy for code splitting
 */

import { lazy, Suspense } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

// Lazy load chart components
const StatusChart = lazy(() =>
  import('./StatusChart').then((m) => ({ default: m.StatusChart }))
);
const PriorityChart = lazy(() =>
  import('./PriorityChart').then((m) => ({ default: m.PriorityChart }))
);
const UserChart = lazy(() =>
  import('./UserChart').then((m) => ({ default: m.UserChart }))
);
const ProjectChart = lazy(() =>
  import('./ProjectChart').then((m) => ({ default: m.ProjectChart }))
);

// Chart loading skeleton
function ChartSkeleton() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <Skeleton className="h-6 w-32" />
        </CardTitle>
      </CardHeader>
      <CardContent>
        <Skeleton className="h-[300px] w-full" />
      </CardContent>
    </Card>
  );
}

// Lazy-loaded chart wrappers with Suspense
export function LazyStatusChart(props: any) {
  return (
    <Suspense fallback={<ChartSkeleton />}>
      <StatusChart {...props} />
    </Suspense>
  );
}

export function LazyPriorityChart(props: any) {
  return (
    <Suspense fallback={<ChartSkeleton />}>
      <PriorityChart {...props} />
    </Suspense>
  );
}

export function LazyUserChart(props: any) {
  return (
    <Suspense fallback={<ChartSkeleton />}>
      <UserChart {...props} />
    </Suspense>
  );
}

export function LazyProjectChart(props: any) {
  return (
    <Suspense fallback={<ChartSkeleton />}>
      <ProjectChart {...props} />
    </Suspense>
  );
}

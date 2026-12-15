import { Suspense, lazy } from 'react';
import { ErrorBoundary } from 'react-error-boundary';
import { Card } from '@/components/ui/card';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Settings,
  Shield,
  Lock,
  Key,
  Clock,
  AlertTriangle,
  ArrowLeft,
  Save,
  RefreshCw,
} from 'lucide-react';
import { useLocation } from 'wouter';
import { useSecurityConfig } from '@/hooks/useSecurityConfig';
import { ROUTES } from '@/lib/routes';

// Lazy load tab components for code splitting
const AuthenticationTab = lazy(
  () => import('@/components/security-settings/AuthenticationTab')
);
const PasswordPolicyTab = lazy(
  () => import('@/components/security-settings/PasswordPolicyTab')
);
const AccessControlTab = lazy(
  () => import('@/components/security-settings/AccessControlTab')
);
const AuditLoggingTab = lazy(
  () => import('@/components/security-settings/AuditLoggingTab')
);

// Loading skeleton
function SettingsSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading settings">
      <div className="grid gap-6 md:grid-cols-2">
        {[1, 2, 3, 4].map((i) => (
          <Card key={i} className="p-6">
            <div className="h-6 w-32 bg-gray-200 rounded animate-pulse mb-4" />
            <div className="space-y-3">
              <div className="h-10 bg-gray-200 rounded animate-pulse" />
              <div className="h-10 bg-gray-200 rounded animate-pulse" />
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}

// Error fallback
function ErrorFallback({ error }: { error: Error }) {
  return (
    <Alert variant="destructive">
      <AlertTriangle className="h-4 w-4" aria-hidden="true" />
      <AlertDescription>{error.message}</AlertDescription>
    </Alert>
  );
}

function PageHeader() {
  return (
    <div className="flex items-center justify-between">
      <h1 className="text-3xl font-bold flex items-center gap-2">
        <Settings className="h-8 w-8" aria-hidden="true" />
        Security Settings
      </h1>
    </div>
  );
}

export default function SecuritySettings() {
  const [, navigate] = useLocation();
  const { config, isLoading, error, hasChanges, reset, save, isSaving } =
    useSecurityConfig();

  if (isLoading) {
    return (
      <div className="space-y-6">
        <PageHeader />
        <SettingsSkeleton />
      </div>
    );
  }

  if (error || !config) {
    console.error('[SecuritySettings] Error loading config:', {
      error,
      hasConfig: !!config,
      errorMessage: error instanceof Error ? error.message : 'Unknown error',
      errorStack: error instanceof Error ? error.stack : undefined,
    });

    return (
      <div className="space-y-6">
        <PageHeader />
        <Alert variant="destructive">
          <AlertTriangle className="h-4 w-4" aria-hidden="true" />
          <AlertDescription>
            {error instanceof Error
              ? error.message
              : 'Failed to load security configuration'}
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-2">
            <Settings className="h-8 w-8" aria-hidden="true" />
            Security Settings
          </h1>
          <p className="text-muted-foreground mt-1">
            Configure security policies and access controls
          </p>
        </div>

        <div className="flex gap-2 items-center">
          {hasChanges && (
            <Badge variant="outline" className="mr-2">
              Unsaved changes
            </Badge>
          )}
          <Button
            variant="outline"
            onClick={reset}
            disabled={!hasChanges || isSaving}
            aria-label="Reset changes"
          >
            <RefreshCw className="h-4 w-4 mr-2" aria-hidden="true" />
            Reset
          </Button>
          <Button
            onClick={save}
            disabled={!hasChanges || isSaving}
            aria-label="Save changes"
          >
            <Save className="h-4 w-4 mr-2" aria-hidden="true" />
            {isSaving ? 'Saving...' : 'Save Changes'}
          </Button>
          <Button
            variant="outline"
            onClick={() => navigate(ROUTES.ADMIN.SECURITY.DASHBOARD)}
            aria-label="Back to dashboard"
          >
            <ArrowLeft className="h-4 w-4 mr-2" aria-hidden="true" />
            Back
          </Button>
        </div>
      </div>

      {/* Info Banner */}
      <Alert>
        <Shield className="h-4 w-4" />
        <AlertDescription>
          Changes take effect immediately after saving. Ensure you understand
          the impact of each setting before applying.
        </AlertDescription>
      </Alert>

      <Tabs defaultValue="authentication" className="space-y-6">
        <TabsList className="grid w-full grid-cols-4">
          <TabsTrigger value="authentication">
            <Lock className="h-4 w-4 mr-2" />
            Authentication
          </TabsTrigger>
          <TabsTrigger value="password">
            <Key className="h-4 w-4 mr-2" />
            Password Policy
          </TabsTrigger>
          <TabsTrigger value="access">
            <Shield className="h-4 w-4 mr-2" />
            Access Control
          </TabsTrigger>
          <TabsTrigger value="audit">
            <Clock className="h-4 w-4 mr-2" />
            Audit & Logging
          </TabsTrigger>
        </TabsList>

        <ErrorBoundary FallbackComponent={ErrorFallback}>
          <Suspense fallback={<SettingsSkeleton />}>
            <TabsContent value="authentication">
              <AuthenticationTab />
            </TabsContent>

            <TabsContent value="password">
              <PasswordPolicyTab />
            </TabsContent>

            <TabsContent value="access">
              <AccessControlTab />
            </TabsContent>

            <TabsContent value="audit">
              <AuditLoggingTab />
            </TabsContent>
          </Suspense>
        </ErrorBoundary>
      </Tabs>
    </div>
  );
}

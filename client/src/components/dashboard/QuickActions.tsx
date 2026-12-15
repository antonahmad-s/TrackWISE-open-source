import { memo } from 'react';
import { Button } from '@/components/ui/button';
import { AlertTriangle, Lock, Shield } from 'lucide-react';
import { useLocation } from 'wouter';
import { ROUTES } from '@/lib/routes';

export const QuickActions = memo(() => {
  const [, navigate] = useLocation();

  return (
    <div className="grid gap-4 md:grid-cols-3">
      <Button
        variant="outline"
        className="h-auto py-4"
        onClick={() => navigate(ROUTES.ADMIN.SECURITY.INCIDENTS)}
        aria-label="Navigate to all incidents page"
      >
        <div className="text-center">
          <AlertTriangle className="h-6 w-6 mx-auto mb-2" aria-hidden="true" />
          <div className="font-medium">View All Incidents</div>
          <div className="text-xs text-muted-foreground mt-1">
            Manage security incidents
          </div>
        </div>
      </Button>

      <Button
        variant="outline"
        className="h-auto py-4"
        onClick={() => navigate(ROUTES.ADMIN.SECURITY.AUTH_LOGS)}
        aria-label="Navigate to authentication logs"
      >
        <div className="text-center">
          <Lock className="h-6 w-6 mx-auto mb-2" aria-hidden="true" />
          <div className="font-medium">Authentication Logs</div>
          <div className="text-xs text-muted-foreground mt-1">
            Review login activity
          </div>
        </div>
      </Button>

      <Button
        variant="outline"
        className="h-auto py-4"
        onClick={() => navigate(ROUTES.ADMIN.SECURITY.SETTINGS)}
        aria-label="Navigate to security settings"
      >
        <div className="text-center">
          <Shield className="h-6 w-6 mx-auto mb-2" aria-hidden="true" />
          <div className="font-medium">Security Settings</div>
          <div className="text-xs text-muted-foreground mt-1">
            Configure security options
          </div>
        </div>
      </Button>
    </div>
  );
});

QuickActions.displayName = 'QuickActions';

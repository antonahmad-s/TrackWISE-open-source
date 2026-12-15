import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Clock, AlertTriangle } from 'lucide-react';
import { useSecurityConfigStore } from '@/stores/useSecurityConfigStore';
import { useLocation } from 'wouter';
import { ROUTES } from '@/lib/routes';

export default function AuditLoggingTab() {
  const { config, updateField } = useSecurityConfigStore();
  const [, navigate] = useLocation();

  if (!config) return null;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Clock className="h-5 w-5" />
            Audit Logging
          </CardTitle>
          <CardDescription>
            Configure security event logging and retention
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label>Enable Audit Logging</Label>
              <p className="text-sm text-muted-foreground">
                Log all security-related events
              </p>
            </div>
            <Switch
              checked={config.enableAuditLog}
              onCheckedChange={(checked) =>
                updateField('enableAuditLog', checked)
              }
            />
          </div>

          {config.enableAuditLog && (
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="audit-retention">
                  Log Retention Period (days)
                </Label>
                <Select
                  value={config.auditLogRetention.toString()}
                  onValueChange={(value) =>
                    updateField('auditLogRetention', parseInt(value))
                  }
                >
                  <SelectTrigger id="audit-retention">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="30">30 days</SelectItem>
                    <SelectItem value="60">60 days</SelectItem>
                    <SelectItem value="90">90 days</SelectItem>
                    <SelectItem value="180">180 days</SelectItem>
                    <SelectItem value="365">1 year</SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-sm text-muted-foreground">
                  Older logs will be automatically deleted
                </p>
              </div>

              <div className="p-4 bg-muted rounded-lg">
                <h4 className="font-medium mb-2">Logged Events</h4>
                <ul className="text-sm text-muted-foreground space-y-1">
                  <li>✓ Login attempts (success/failure)</li>
                  <li>✓ Session management (create/expire/revoke)</li>
                  <li>✓ Password changes and resets</li>
                  <li>✓ Permission and role changes</li>
                  <li>✓ Security incidents and alerts</li>
                  <li>✓ Admin actions and configurations</li>
                </ul>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Quick Actions</CardTitle>
          <CardDescription>Common security maintenance tasks</CardDescription>
        </CardHeader>
        <CardContent className="flex gap-4 flex-wrap">
          <Button
            variant="outline"
            onClick={() => navigate(ROUTES.ADMIN.SECURITY.AUTH_LOGS)}
          >
            <Clock className="h-4 w-4 mr-2" />
            View Auth Logs
          </Button>
          <Button
            variant="outline"
            onClick={() => navigate(ROUTES.ADMIN.SECURITY.INCIDENTS)}
          >
            <AlertTriangle className="h-4 w-4 mr-2" />
            View Incidents
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

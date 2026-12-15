import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Clock, Ban, Shield } from 'lucide-react';
import { useSecurityConfigStore } from '@/stores/useSecurityConfigStore';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { AlertTriangle } from 'lucide-react';

export default function AuthenticationTab() {
  const { config, updateField } = useSecurityConfigStore();

  if (!config) return null;

  return (
    <div className="grid gap-6 md:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Clock className="h-5 w-5" />
            Session Settings
          </CardTitle>
          <CardDescription>
            Configure session timeout and token policies
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="session-timeout">Session Timeout (minutes)</Label>
            <Input
              id="session-timeout"
              type="number"
              min={5}
              max={480}
              value={config.sessionTimeout}
              onChange={(e) =>
                updateField('sessionTimeout', parseInt(e.target.value) || 30)
              }
            />
            <p className="text-sm text-muted-foreground">
              Inactive sessions will be terminated after this period
            </p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Ban className="h-5 w-5" />
            Login Protection
          </CardTitle>
          <CardDescription>
            Configure brute-force protection settings
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="max-attempts">Max Login Attempts</Label>
            <Input
              id="max-attempts"
              type="number"
              min={3}
              max={10}
              value={config.maxLoginAttempts}
              onChange={(e) =>
                updateField('maxLoginAttempts', parseInt(e.target.value) || 5)
              }
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="lockout-duration">Lockout Duration (minutes)</Label>
            <Input
              id="lockout-duration"
              type="number"
              min={5}
              max={60}
              value={config.lockoutDuration}
              onChange={(e) =>
                updateField('lockoutDuration', parseInt(e.target.value) || 15)
              }
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Shield className="h-5 w-5" />
            Multi-Factor Authentication
          </CardTitle>
          <CardDescription>
            Require additional verification for login
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label htmlFor="require-mfa">Require MFA</Label>
              <p className="text-sm text-muted-foreground">
                All users must set up 2FA
              </p>
            </div>
            <Switch
              id="require-mfa"
              checked={config.requireMfa}
              onCheckedChange={(checked) => updateField('requireMfa', checked)}
            />
          </div>
          <Alert>
            <AlertTriangle className="h-4 w-4" />
            <AlertDescription>
              MFA feature is coming soon. This setting will be enabled in a
              future update.
            </AlertDescription>
          </Alert>
        </CardContent>
      </Card>
    </div>
  );
}

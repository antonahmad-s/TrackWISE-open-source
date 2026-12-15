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
import { Key } from 'lucide-react';
import { useSecurityConfigStore } from '@/stores/useSecurityConfigStore';

export default function PasswordPolicyTab() {
  const { config, updateField } = useSecurityConfigStore();

  if (!config) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Key className="h-5 w-5" />
          Password Requirements
        </CardTitle>
        <CardDescription>
          Set minimum requirements for user passwords
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="space-y-2">
          <Label htmlFor="password-min-length">Minimum Password Length</Label>
          <Input
            id="password-min-length"
            type="number"
            min={6}
            max={32}
            value={config.passwordMinLength}
            onChange={(e) =>
              updateField('passwordMinLength', parseInt(e.target.value) || 8)
            }
          />
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label>Require Uppercase</Label>
              <p className="text-sm text-muted-foreground">
                At least one uppercase letter (A-Z)
              </p>
            </div>
            <Switch
              checked={config.passwordRequireUppercase}
              onCheckedChange={(checked) =>
                updateField('passwordRequireUppercase', checked)
              }
            />
          </div>

          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label>Require Lowercase</Label>
              <p className="text-sm text-muted-foreground">
                At least one lowercase letter (a-z)
              </p>
            </div>
            <Switch
              checked={config.passwordRequireLowercase}
              onCheckedChange={(checked) =>
                updateField('passwordRequireLowercase', checked)
              }
            />
          </div>

          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label>Require Numbers</Label>
              <p className="text-sm text-muted-foreground">
                At least one number (0-9)
              </p>
            </div>
            <Switch
              checked={config.passwordRequireNumbers}
              onCheckedChange={(checked) =>
                updateField('passwordRequireNumbers', checked)
              }
            />
          </div>

          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label>Require Symbols</Label>
              <p className="text-sm text-muted-foreground">
                At least one special character (!@#$%...)
              </p>
            </div>
            <Switch
              checked={config.passwordRequireSymbols}
              onCheckedChange={(checked) =>
                updateField('passwordRequireSymbols', checked)
              }
            />
          </div>
        </div>

        {/* Password strength preview */}
        <div className="p-4 bg-muted rounded-lg">
          <Label className="mb-2 block">Current Policy Preview</Label>
          <code className="text-sm">
            Min {config.passwordMinLength} chars
            {config.passwordRequireUppercase && ' + uppercase'}
            {config.passwordRequireLowercase && ' + lowercase'}
            {config.passwordRequireNumbers && ' + number'}
            {config.passwordRequireSymbols && ' + symbol'}
          </code>
        </div>
      </CardContent>
    </Card>
  );
}

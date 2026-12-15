import { useState, useCallback } from 'react';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { CheckCircle, Ban, Shield } from 'lucide-react';
import { useSecurityConfigStore } from '@/stores/useSecurityConfigStore';
import { sanitizeIpInput } from '@/schemas/securityConfigSchema';
import { useToast } from '@/hooks/use-toast';
import { z } from 'zod';

export default function AccessControlTab() {
  const { config, updateField } = useSecurityConfigStore();
  const { toast } = useToast();
  const [ipInput, setIpInput] = useState('');
  const [blacklistIpInput, setBlacklistIpInput] = useState('');

  // Validate and add whitelist IP
  const addWhitelistIp = useCallback(() => {
    if (!config) return;

    const sanitized = sanitizeIpInput(ipInput);
    if (!sanitized) return;

    // Validate IP format
    try {
      const ipSchema = z.string().ip({ version: 'v4' });
      ipSchema.parse(sanitized.split('/')[0]); // Validate without CIDR

      if (config.ipWhitelist.includes(sanitized)) {
        toast({
          title: 'Duplicate IP',
          description: 'This IP is already in the whitelist.',
          variant: 'destructive',
        });
        return;
      }

      if (config.ipWhitelist.length >= 100) {
        toast({
          title: 'Limit Reached',
          description: 'Maximum 100 IPs allowed in whitelist.',
          variant: 'destructive',
        });
        return;
      }

      updateField('ipWhitelist', [...config.ipWhitelist, sanitized]);
      setIpInput('');

      toast({
        title: 'IP Added',
        description: `${sanitized} added to whitelist.`,
      });
    } catch {
      toast({
        title: 'Invalid IP',
        description: 'Please enter a valid IPv4 address.',
        variant: 'destructive',
      });
    }
  }, [ipInput, config, updateField, toast]);

  const removeWhitelistIp = useCallback(
    (ip: string) => {
      if (!config) return;
      updateField(
        'ipWhitelist',
        config.ipWhitelist.filter((i) => i !== ip)
      );
    },
    [config, updateField]
  );

  // Similar logic for blacklist
  const addBlacklistIp = useCallback(() => {
    if (!config) return;

    const sanitized = sanitizeIpInput(blacklistIpInput);
    if (!sanitized) return;

    try {
      const ipSchema = z.string().ip({ version: 'v4' });
      ipSchema.parse(sanitized.split('/')[0]);

      if (config.ipBlacklist.includes(sanitized)) {
        toast({
          title: 'Duplicate IP',
          description: 'This IP is already blocked.',
          variant: 'destructive',
        });
        return;
      }

      updateField('ipBlacklist', [...config.ipBlacklist, sanitized]);
      setBlacklistIpInput('');

      toast({
        title: 'IP Blocked',
        description: `${sanitized} added to blacklist.`,
      });
    } catch {
      toast({
        title: 'Invalid IP',
        description: 'Please enter a valid IPv4 address.',
        variant: 'destructive',
      });
    }
  }, [blacklistIpInput, config, updateField, toast]);

  const removeBlacklistIp = useCallback(
    (ip: string) => {
      if (!config) return;
      updateField(
        'ipBlacklist',
        config.ipBlacklist.filter((i) => i !== ip)
      );
    },
    [config, updateField]
  );

  if (!config) return null;

  return (
    <div className="grid gap-6 md:grid-cols-2">
      {/* IP Whitelist Card */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CheckCircle className="h-5 w-5 text-green-500" />
            IP Whitelist
          </CardTitle>
          <CardDescription>
            Only allow access from these IP addresses
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex gap-2">
            <Input
              placeholder="e.g., 192.168.1.1"
              value={ipInput}
              onChange={(e) => setIpInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && addWhitelistIp()}
              aria-label="IP address to whitelist"
              maxLength={45}
            />
            <Button
              onClick={addWhitelistIp}
              size="sm"
              disabled={!ipInput.trim()}
            >
              Add
            </Button>
          </div>

          <div className="space-y-2 max-h-64 overflow-y-auto">
            {config.ipWhitelist.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No IPs whitelisted. All addresses allowed.
              </p>
            ) : (
              config.ipWhitelist.map((ip) => (
                <div
                  key={ip}
                  className="flex items-center justify-between p-2 bg-green-50 dark:bg-green-900/20 rounded"
                >
                  <code className="text-sm font-mono">{ip}</code>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => removeWhitelistIp(ip)}
                    aria-label={`Remove ${ip} from whitelist`}
                  >
                    Remove
                  </Button>
                </div>
              ))
            )}
          </div>
        </CardContent>
      </Card>

      {/* IP Blacklist Card */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Ban className="h-5 w-5 text-red-500" />
            IP Blacklist
          </CardTitle>
          <CardDescription>
            Block access from these IP addresses
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex gap-2">
            <Input
              placeholder="e.g., 203.0.113.1"
              value={blacklistIpInput}
              onChange={(e) => setBlacklistIpInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && addBlacklistIp()}
              aria-label="IP address to blacklist"
              maxLength={45}
            />
            <Button
              onClick={addBlacklistIp}
              size="sm"
              variant="destructive"
              disabled={!blacklistIpInput.trim()}
            >
              Block
            </Button>
          </div>

          <div className="space-y-2 max-h-64 overflow-y-auto">
            {config.ipBlacklist.length === 0 ? (
              <p className="text-sm text-muted-foreground">No IPs blocked.</p>
            ) : (
              config.ipBlacklist.map((ip) => (
                <div
                  key={ip}
                  className="flex items-center justify-between p-2 bg-red-50 dark:bg-red-900/20 rounded"
                >
                  <code className="text-sm font-mono">{ip}</code>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => removeBlacklistIp(ip)}
                    aria-label={`Unblock ${ip}`}
                  >
                    Unblock
                  </Button>
                </div>
              ))
            )}
          </div>
        </CardContent>
      </Card>

      {/* Rate Limiting Card */}
      <Card className="md:col-span-2">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Shield className="h-5 w-5" />
            Rate Limiting
          </CardTitle>
          <CardDescription>
            Protect against abuse and DDoS attacks
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label>Enable Rate Limiting</Label>
              <p className="text-sm text-muted-foreground">
                Limit requests per IP address
              </p>
            </div>
            <Switch
              checked={config.enableRateLimiting}
              onCheckedChange={(checked) =>
                updateField('enableRateLimiting', checked)
              }
            />
          </div>

          {config.enableRateLimiting && (
            <div className="space-y-2">
              <Label htmlFor="rate-limit">Requests per minute</Label>
              <Input
                id="rate-limit"
                type="number"
                min={10}
                max={1000}
                value={config.rateLimit}
                onChange={(e) =>
                  updateField('rateLimit', parseInt(e.target.value) || 100)
                }
              />
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import {
  Send,
  Link as LinkIcon,
  Unlink,
  Bell,
  CheckCircle,
  XCircle,
  MessageSquare,
  Users,
} from 'lucide-react';
import { useToast } from '@/hooks/use-toast';

interface TelegramSettings {
  enabled: boolean;
  botUsername?: string;
  linkedUserId?: number;
  linkedUsername?: string;
  linkedAt?: string;
  notifications: {
    bugAssigned: boolean;
    statusChanged: boolean;
    newComment: boolean;
    mentions: boolean;
  };
}

interface TelegramStats {
  totalUsers: number;
  activeUsers: number;
  messagesSent: number;
  messagesReceived: number;
}

export default function TelegramSettings() {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState<TelegramSettings | null>(null);
  const [stats, setStats] = useState<TelegramStats | null>(null);
  const [testMessage, setTestMessage] = useState('');
  const [sendingTest, setSendingTest] = useState(false);

  useEffect(() => {
    loadSettings();
    loadStats();
  }, []);

  async function loadSettings() {
    try {
      const response = await api.getTelegramNotificationSettings();
      if (response.success) {
        setSettings(response.data);
      }
    } catch (err) {
      console.error('Failed to load telegram settings:', err);
    } finally {
      setLoading(false);
    }
  }

  async function loadStats() {
    try {
      const response = await api.getTelegramStats();
      if (response.success) {
        setStats(response.data);
      }
    } catch (err) {
      console.error('Failed to load telegram stats:', err);
    }
  }

  async function updateNotificationSetting(
    key: keyof TelegramSettings['notifications'],
    value: boolean
  ) {
    if (!settings) return;

    const updatedSettings = {
      ...settings,
      notifications: {
        ...settings.notifications,
        [key]: value,
      },
    };

    try {
      const response = await api.updateTelegramNotificationSettings(
        updatedSettings
      );
      if (response.success) {
        setSettings(updatedSettings);
        toast({
          title: 'Settings updated',
          description: 'Telegram notification settings saved successfully',
        });
      } else {
        toast({
          title: 'Update failed',
          description: response.errors || 'Failed to update settings',
          variant: 'destructive',
        });
      }
    } catch (_err) {
      toast({
        title: 'Network error',
        description: 'Failed to connect to server',
        variant: 'destructive',
      });
    }
  }

  async function unlinkAccount() {
    try {
      const response = await api.unlinkTelegramAccount();
      if (response.success) {
        toast({
          title: 'Account unlinked',
          description: 'Your Telegram account has been disconnected',
        });
        loadSettings();
      } else {
        toast({
          title: 'Unlink failed',
          description: response.errors || 'Failed to unlink account',
          variant: 'destructive',
        });
      }
    } catch (_err) {
      toast({
        title: 'Network error',
        description: 'Failed to connect to server',
        variant: 'destructive',
      });
    }
  }

  async function sendTestMessage() {
    if (!testMessage.trim() || !settings?.linkedUserId) return;

    setSendingTest(true);
    try {
      const response = await api.sendTelegramTestMessage(
        settings.linkedUserId,
        testMessage
      );
      if (response.success) {
        toast({
          title: 'Test message sent',
          description: 'Check your Telegram app',
        });
        setTestMessage('');
      } else {
        toast({
          title: 'Send failed',
          description: response.errors || 'Failed to send test message',
          variant: 'destructive',
        });
      }
    } catch (_err) {
      toast({
        title: 'Network error',
        description: 'Failed to connect to server',
        variant: 'destructive',
      });
    } finally {
      setSendingTest(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <p className="text-muted-foreground">Loading Telegram settings...</p>
      </div>
    );
  }

  const isLinked = !!settings?.linkedUserId;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold flex items-center gap-2">
          <MessageSquare className="h-8 w-8" />
          Telegram Integration
        </h1>
        <p className="text-muted-foreground mt-1">
          Receive bug notifications via Telegram
        </p>
      </div>

      {/* Stats Cards */}
      {stats && (
        <div className="grid gap-4 md:grid-cols-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-medium flex items-center gap-2">
                <Users className="h-4 w-4" />
                Total Users
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{stats.totalUsers}</div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-medium flex items-center gap-2">
                <CheckCircle className="h-4 w-4 text-green-500" />
                Active Users
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{stats.activeUsers}</div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-medium flex items-center gap-2">
                <Send className="h-4 w-4" />
                Messages Sent
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{stats.messagesSent}</div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-medium flex items-center gap-2">
                <MessageSquare className="h-4 w-4" />
                Messages Received
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{stats.messagesReceived}</div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Connection Status */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            {isLinked ? (
              <CheckCircle className="h-5 w-5 text-green-500" />
            ) : (
              <XCircle className="h-5 w-5 text-muted-foreground" />
            )}
            Connection Status
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {isLinked ? (
            <>
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-medium">Connected to Telegram</p>
                  <p className="text-sm text-muted-foreground">
                    @{settings?.linkedUsername || 'Unknown'}
                  </p>
                  {settings?.linkedAt && (
                    <p className="text-xs text-muted-foreground mt-1">
                      Linked on {new Date(settings.linkedAt).toLocaleString()}
                    </p>
                  )}
                </div>
                <Button
                  variant="outline"
                  onClick={unlinkAccount}
                  className="gap-2"
                >
                  <Unlink className="h-4 w-4" />
                  Unlink Account
                </Button>
              </div>
            </>
          ) : (
            <>
              <Alert>
                <AlertDescription>
                  To link your Telegram account:
                  <ol className="list-decimal list-inside mt-2 space-y-1">
                    <li>
                      Open Telegram and search for{' '}
                      <strong>@{settings?.botUsername || 'YourBot'}</strong>
                    </li>
                    <li>Start a chat by clicking &quot;Start&quot;</li>
                    <li>Send the command: /link</li>
                    <li>Follow the verification instructions</li>
                  </ol>
                </AlertDescription>
              </Alert>
              <Button className="gap-2" disabled>
                <LinkIcon className="h-4 w-4" />
                Link via Telegram Bot
              </Button>
              <p className="text-xs text-muted-foreground">
                Note: You must initiate linking from Telegram app
              </p>
            </>
          )}
        </CardContent>
      </Card>

      {/* Notification Settings */}
      {isLinked && settings && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Bell className="h-5 w-5" />
              Notification Preferences
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="font-medium">Bug Assigned to You</p>
                <p className="text-sm text-muted-foreground">
                  Get notified when a bug is assigned to you
                </p>
              </div>
              <Switch
                checked={settings.notifications.bugAssigned}
                onCheckedChange={(checked) =>
                  updateNotificationSetting('bugAssigned', checked)
                }
              />
            </div>

            <Separator />

            <div className="flex items-center justify-between">
              <div>
                <p className="font-medium">Status Changes</p>
                <p className="text-sm text-muted-foreground">
                  Get notified when bug status is updated
                </p>
              </div>
              <Switch
                checked={settings.notifications.statusChanged}
                onCheckedChange={(checked) =>
                  updateNotificationSetting('statusChanged', checked)
                }
              />
            </div>

            <Separator />

            <div className="flex items-center justify-between">
              <div>
                <p className="font-medium">New Comments</p>
                <p className="text-sm text-muted-foreground">
                  Get notified about comments on bugs you&apos;re watching
                </p>
              </div>
              <Switch
                checked={settings.notifications.newComment}
                onCheckedChange={(checked) =>
                  updateNotificationSetting('newComment', checked)
                }
              />
            </div>

            <Separator />

            <div className="flex items-center justify-between">
              <div>
                <p className="font-medium">Mentions</p>
                <p className="text-sm text-muted-foreground">
                  Get notified when someone mentions you
                </p>
              </div>
              <Switch
                checked={settings.notifications.mentions}
                onCheckedChange={(checked) =>
                  updateNotificationSetting('mentions', checked)
                }
              />
            </div>
          </CardContent>
        </Card>
      )}

      {/* Test Message */}
      {isLinked && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Send className="h-5 w-5" />
              Send Test Message
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex gap-2">
              <Input
                placeholder="Type a test message..."
                value={testMessage}
                onChange={(e) => setTestMessage(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    sendTestMessage();
                  }
                }}
              />
              <Button
                onClick={sendTestMessage}
                disabled={!testMessage.trim() || sendingTest}
              >
                {sendingTest ? 'Sending...' : 'Send'}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Send a test message to verify your Telegram connection
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

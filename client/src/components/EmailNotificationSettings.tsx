import { useEffect, useState, useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { api } from '@/lib/api';
import {
  canManageEmailProvider,
  canManageEmailTemplates,
  canViewNotificationLogs,
} from '@/lib/permissions';
import {
  Loader2,
  Mail,
  TestTube,
  Save,
  Settings,
  FileText,
  List,
  RefreshCw,
} from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';

interface EmailSettings {
  bug_assigned: boolean;
  bug_status_changed: boolean;
  bug_status_qa_changed: boolean;
  bug_commented: boolean;
  bug_created: boolean;
  bug_updated: boolean;
  email_frequency: 'immediate' | 'daily' | 'weekly';
  email_enabled: boolean;
}

interface EmailProviderSettings {
  provider: 'smtp' | 'mailersend' | 'sendgrid' | 'ses' | 'resend';
  smtp_host?: string;
  smtp_port?: number;
  smtp_secure?: boolean;
  smtp_user?: string;
  smtp_pass?: string;
  api_key?: string;
  from_email: string;
  from_name: string;
  // MailerSend template IDs
  mailersend_template_bug_assigned?: string;
  mailersend_template_bug_status_changed?: string;
  mailersend_template_bug_commented?: string;
  mailersend_template_bug_created?: string;
  mailersend_template_bug_updated?: string;
  mailersend_template_test_email?: string;
}

interface EmailTemplate {
  unified_subject: string;
  unified_body: string;
  unified_text: string;
}

export function EmailNotificationSettings() {
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  // Track if we're doing a bulk save to prevent duplicate toasts
  const isBulkSaving = useRef(false);

  const [settings, setSettings] = useState<EmailSettings>({
    bug_assigned: true,
    bug_status_changed: true,
    bug_status_qa_changed: true,
    bug_commented: true,
    bug_created: false,
    bug_updated: false,
    email_frequency: 'immediate',
    email_enabled: true,
  });

  const [providerSettings, setProviderSettings] =
    useState<EmailProviderSettings>({
      provider: 'smtp',
      smtp_host: '',
      smtp_port: 587,
      smtp_secure: false,
      smtp_user: '',
      smtp_pass: '',
      from_email: '',
      from_name: '',
    });

  const [templates, setTemplates] = useState<EmailTemplate>({
    unified_subject: 'TrackWISE — Bug Notification: {bug_title}',
    unified_body: `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; background-color: #ffffff;">
        <div style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); padding: 30px; border-radius: 12px; margin-bottom: 20px; color: white;">
          <h1 style="margin: 0; font-size: 24px; font-weight: 600; text-align: center;">TrackWISE — Bug Notification</h1>
        </div>

        <div style="background: #f8f9fa; padding: 25px; border-radius: 8px; margin-bottom: 20px; border-left: 4px solid #667eea;">
          <p style="margin: 0 0 15px 0; font-size: 16px; color: #333;"><strong>Hello {user_name},</strong></p>

          <div style="background: white; padding: 20px; border-radius: 6px; border: 1px solid #e9ecef;">
            <p style="margin: 0 0 10px 0; font-size: 14px; color: #6c757d;"><strong>Project:</strong> {project_name} | <strong>Bug:</strong> {bug_title} (ID: {bug_id}) | <strong>Status:</strong> {bug_status}</p>

            <p style="margin: 0 0 10px 0; font-size: 14px;"><strong>Summary:</strong> {bug_summary}</p>
            <p style="margin: 0 0 10px 0; font-size: 14px;"><strong>Assigned to:</strong> {assigned_user}</p>
            <p style="margin: 0 0 15px 0; font-size: 14px;"><strong>Priority:</strong> {priority} | <strong>Severity:</strong> {severity}</p>
            <p style="margin: 0 0 15px 0; font-size: 14px;"><strong>Reported on:</strong> {report_date}</p>

            <p style="margin: 0; font-size: 14px; color: #495057;">{notification_message}</p>
          </div>

          <div style="text-align: center; margin: 25px 0;">
            <a href="{bug_link}" style="display: inline-block; padding: 12px 24px; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; text-decoration: none; border-radius: 6px; font-weight: 500; font-size: 16px;">View Bug Details</a>
          </div>
        </div>

        <div style="text-align: center; color: #6c757d; font-size: 12px; border-top: 1px solid #e9ecef; padding-top: 20px;">
          <p style="margin: 0 0 10px 0;">— Sent automatically by TrackWISE</p>
          <p style="margin: 0 0 10px 0;">© {current_year} TrackWISE.</p>
          <p style="margin: 0;"><a href="{app_url}" style="color: #667eea; text-decoration: none;">Manage bugs faster at {app_url}</a></p>
        </div>
      </div>
    `,
    unified_text: `
TrackWISE — Bug Notification

Project: {project_name} | Bug: {bug_title} (ID: {bug_id}) | Status: {bug_status}

Summary: {bug_summary}
Assigned to: {assigned_user}
Priority: {priority} | Severity: {severity}
Reported on: {report_date}

{notification_message}

View bug details: {bug_link}
— Sent automatically by TrackWISE

© {current_year} TrackWISE.

Manage bugs faster at {app_url}
    `,
  });

  // Fetch current email settings
  const { data: settingsData, isLoading: settingsLoading } = useQuery({
    queryKey: ['email-settings'],
    queryFn: async () => {
      const response = await api.getEmailNotificationSettings();
      if (!response.success || !response.data) {
        throw new Error(response.message || 'Failed to fetch email settings');
      }
      // Normalize boolean fields
      const normalizedData = {
        ...response.data,
        bug_assigned: Boolean(response.data.bug_assigned),
        bug_status_changed: Boolean(response.data.bug_status_changed),
        bug_status_qa_changed: Boolean(response.data.bug_status_qa_changed),
        bug_commented: Boolean(response.data.bug_commented),
        bug_created: Boolean(response.data.bug_created),
        bug_updated: Boolean(response.data.bug_updated),
        email_enabled: Boolean(response.data.email_enabled),
      };
      return normalizedData;
    },
    enabled: !!user,
  });

  // Fetch email provider settings
  const {
    data: providerData,
    isLoading: providerLoading,
    error: _providerError,
  } = useQuery({
    queryKey: ['email-provider-settings'],
    queryFn: async () => {
      const response = await api.getEmailProviderSettings();
      if (!response.success || !response.data) {
        throw new Error(
          response.message || 'Failed to fetch provider settings'
        );
      }
      // Normalize data - ensure boolean for smtp_secure
      const normalizedData = {
        ...response.data,
        smtp_secure: Boolean(response.data.smtp_secure),
      };
      return normalizedData;
    },
    enabled: !!user && (user.role === 'admin' || user.role === 'superadmin'),
    refetchOnWindowFocus: true,
    staleTime: 0, // Always consider data stale to ensure fresh data on refetch
    retry: false, // Don't retry on permission errors
  });

  // Fetch email templates
  const {
    data: templatesData,
    isLoading: templatesLoading,
    error: _templatesError,
  } = useQuery({
    queryKey: ['email-templates'],
    queryFn: async () => {
      const response = await api.getEmailTemplates();
      if (!response.success || !response.data) {
        throw new Error(response.message || 'Failed to fetch email templates');
      }
      return response.data;
    },
    enabled: !!user && (user.role === 'admin' || user.role === 'superadmin'),
    retry: false,
  });

  // Fetch email logs
  const [logsFilters, setLogsFilters] = useState({
    status: 'all',
    email_type: 'all',
    limit: 50,
    offset: 0,
  });

  const {
    data: logsData,
    isLoading: logsLoading,
    error: _logsError,
    refetch: refetchLogs,
  } = useQuery({
    queryKey: ['email-logs', logsFilters],
    queryFn: async () => {
      const response = await api.getEmailLogs(logsFilters);
      if (!response.success || !response.data) {
        throw new Error(response.message || 'Failed to fetch email logs');
      }
      return response.data;
    },
    enabled: !!user && (user.role === 'admin' || user.role === 'superadmin'),
    retry: false,
  });

  // Update settings when data is loaded
  useEffect(() => {
    if (settingsData) {
      // Ensure all boolean fields are properly converted
      const normalizedSettings = {
        ...settingsData,
        bug_assigned: Boolean(settingsData.bug_assigned),
        bug_status_changed: Boolean(settingsData.bug_status_changed),
        bug_status_qa_changed: Boolean(settingsData.bug_status_qa_changed),
        bug_commented: Boolean(settingsData.bug_commented),
        bug_created: Boolean(settingsData.bug_created),
        bug_updated: Boolean(settingsData.bug_updated),
        email_enabled: Boolean(settingsData.email_enabled),
      };
      setSettings(normalizedSettings);
    }
  }, [settingsData]);

  useEffect(() => {
    if (providerData) {
      // Ensure boolean conversion for smtp_secure
      const normalizedData = {
        ...providerData,
        smtp_secure: Boolean(providerData.smtp_secure),
      };
      setProviderSettings(normalizedData);
    }
  }, [providerData]);

  useEffect(() => {
    if (templatesData) {
      setTemplates(templatesData);
    }
  }, [templatesData]);

  // Update email settings mutation
  const updateSettingsMutation = useMutation({
    mutationFn: async (newSettings: EmailSettings) => {
      const response = await api.updateEmailNotificationSettings(newSettings);
      if (!response.success) {
        throw new Error(response.message || 'Failed to update email settings');
      }
      return response;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['email-settings'] });
      // Only show toast if not part of bulk save
      if (!isBulkSaving.current) {
        toast({
          title: 'Success',
          description: 'Email notification settings updated successfully',
        });
      }
    },
    onError: (error: any) => {
      // Always show error toasts
      toast({
        title: 'Error',
        description: error.message || 'Failed to update email settings',
        variant: 'destructive',
      });
    },
  });

  // Update provider settings mutation
  const updateProviderMutation = useMutation({
    mutationFn: async (newSettings: EmailProviderSettings) => {
      const response = await api.updateEmailProviderSettings(newSettings);
      if (!response.success) {
        throw new Error(
          response.message || 'Failed to update provider settings'
        );
      }
      return response;
    },
    onSuccess: (response) => {
      // Update local state with server response to ensure consistency
      if (response.data) {
        setProviderSettings(response.data);
      }

      // Invalidate and refetch
      queryClient.invalidateQueries({ queryKey: ['email-provider-settings'] });

      // Only show toast if not part of bulk save
      if (!isBulkSaving.current) {
        toast({
          title: 'Success',
          description: 'Email provider settings updated successfully',
        });
      }
    },
    onError: (error: any) => {
      console.error('❌ Provider settings save error:', error);
      // Always show error toasts
      toast({
        title: 'Error',
        description: error.message || 'Failed to update provider settings',
        variant: 'destructive',
      });
    },
  });

  // Update templates mutation
  const updateTemplatesMutation = useMutation({
    mutationFn: async (newTemplates: EmailTemplate) => {
      const response = await api.updateEmailTemplates(newTemplates);
      if (!response.success) {
        throw new Error(response.message || 'Failed to update email templates');
      }
      return response;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['email-templates'] });
      toast({
        title: 'Success',
        description: 'Email templates updated successfully',
      });
    },
    onError: (error: any) => {
      toast({
        title: 'Error',
        description: error.message || 'Failed to update email templates',
        variant: 'destructive',
      });
    },
  });

  // Test email mutation
  const testEmailMutation = useMutation({
    mutationFn: async () => {
      const response = await api.testEmailNotification();
      if (!response.success) {
        throw new Error(response.message || 'Failed to send test email');
      }
      return response;
    },
    onSuccess: () => {
      toast({
        title: 'Test Email Sent',
        description: 'A test email has been sent to your email address',
      });
    },
    onError: (error: any) => {
      toast({
        title: 'Test Email Failed',
        description: error.message || 'Failed to send test email',
        variant: 'destructive',
      });
    },
  });

  const handleSettingChange = (key: keyof EmailSettings, value: any) => {
    setSettings((prev) => ({
      ...prev,
      [key]: value,
    }));
  };

  const handleProviderChange = (
    key: keyof EmailProviderSettings,
    value: any
  ) => {
    setProviderSettings((prev) => ({
      ...prev,
      [key]: value,
    }));
  };

  const handleTemplateChange = (key: keyof EmailTemplate, value: string) => {
    setTemplates((prev) => ({
      ...prev,
      [key]: value,
    }));
  };

  const _handleSaveSettings = () => {
    updateSettingsMutation.mutate(settings);
  };

  const handleSaveProvider = () => {
    updateProviderMutation.mutate(providerSettings);
  };

  const handleSaveTemplates = () => {
    updateTemplatesMutation.mutate(templates);
  };

  // Unified save function for all settings
  const handleSaveAll = async () => {
    try {
      // Set flag to prevent individual toasts
      isBulkSaving.current = true;

      // Save in sequence to ensure data consistency
      await updateSettingsMutation.mutateAsync(settings);
      await updateProviderMutation.mutateAsync(providerSettings);

      // Show single success toast
      toast({
        title: 'Success',
        description: 'All settings saved successfully',
      });
    } catch (error: any) {
      // Individual mutations already show their own error toasts
      console.error('Error saving settings:', error);
    } finally {
      // Reset flag
      isBulkSaving.current = false;
    }
  };

  const isSaving =
    updateSettingsMutation.isPending || updateProviderMutation.isPending;

  const notificationTypes = [
    {
      key: 'bug_assigned' as const,
      label: 'Bug Assigned',
      description: 'When a bug is assigned to you',
    },
    {
      key: 'bug_status_changed' as const,
      label: 'Bug Status Dev Changed',
      description: 'When a bug status dev is updated',
    },
    {
      key: 'bug_status_qa_changed' as const,
      label: 'Bug Status QA Changed',
      description: 'When a bug status QA is updated',
    },
    {
      key: 'bug_commented' as const,
      label: 'Bug Commented',
      description: 'When someone comments on a bug',
    },
    {
      key: 'bug_created' as const,
      label: 'Bug Created',
      description: 'When a new bug is created',
    },
    {
      key: 'bug_updated' as const,
      label: 'Bug Updated',
      description: 'When a bug is updated',
    },
  ];

  const isLoading = settingsLoading || providerLoading || templatesLoading;

  if (isLoading) {
    return (
      <div className="flex items-center justify-center p-8">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-4 md:space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl md:text-2xl font-bold">Email Notifications</h2>
          <p className="text-sm md:text-base text-muted-foreground">
            Configure email notifications and provider settings
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => testEmailMutation.mutate()}
            disabled={testEmailMutation.isPending}
            className="w-full sm:w-auto"
          >
            {testEmailMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin mr-2" />
            ) : (
              <TestTube className="h-4 w-4 mr-2" />
            )}
            <span className="hidden sm:inline">Test Email</span>
            <span className="sm:hidden">Test</span>
          </Button>
        </div>
      </div>

      {/* Admin-only sections alert */}
      {!canManageEmailProvider(user) && (
        <Alert>
          <AlertDescription>
            Email provider configuration and templates are only available to
            administrators. You can only manage your personal notification
            preferences and view your notification history.
          </AlertDescription>
        </Alert>
      )}

      <Tabs defaultValue="settings" className="space-y-4 md:space-y-6">
        <TabsList className="grid w-full grid-cols-2 sm:grid-cols-4 h-auto">
          <TabsTrigger value="settings" className="text-xs sm:text-sm">
            <span className="hidden md:inline">Notification Settings</span>
            <span className="md:hidden">Settings</span>
          </TabsTrigger>
          {canManageEmailProvider(user) && (
            <TabsTrigger value="provider" className="text-xs sm:text-sm">
              <span className="hidden md:inline">Email Provider</span>
              <span className="md:hidden">Provider</span>
            </TabsTrigger>
          )}
          {canManageEmailTemplates(user) && (
            <TabsTrigger value="templates" className="text-xs sm:text-sm">
              <span className="hidden md:inline">Email Templates</span>
              <span className="md:hidden">Templates</span>
            </TabsTrigger>
          )}
          {canViewNotificationLogs(user) && (
            <TabsTrigger value="logs" className="text-xs sm:text-sm">
              <span className="hidden sm:inline">Email Logs</span>
              <span className="sm:hidden">Logs</span>
            </TabsTrigger>
          )}
        </TabsList>

        {/* Notification Settings Tab */}
        <TabsContent value="settings" className="space-y-6">
          {/* General Settings */}
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">General Settings</CardTitle>
              <CardDescription>
                Control overall email notification behavior
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label htmlFor="email-enabled">
                    Enable Email Notifications
                  </Label>
                  <p className="text-sm text-muted-foreground">
                    Turn on/off all email notifications
                  </p>
                </div>
                <Switch
                  id="email-enabled"
                  checked={settings.email_enabled}
                  onCheckedChange={(checked) =>
                    handleSettingChange('email_enabled', checked)
                  }
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="email-frequency">Email Frequency</Label>
                <Select
                  value={settings.email_frequency}
                  onValueChange={(value: any) =>
                    handleSettingChange('email_frequency', value)
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="immediate">Immediate</SelectItem>
                    <SelectItem value="daily">Daily Digest</SelectItem>
                    <SelectItem value="weekly">Weekly Digest</SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-sm text-muted-foreground">
                  How often you want to receive email notifications
                </p>
              </div>
            </CardContent>
          </Card>

          {/* Notification Types */}
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Notification Types</CardTitle>
              <CardDescription>
                Choose which events should trigger email notifications
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {notificationTypes.map((type) => (
                <div
                  key={type.key}
                  className="flex items-center justify-between"
                >
                  <div className="space-y-0.5">
                    <Label htmlFor={type.key}>{type.label}</Label>
                    <p className="text-sm text-muted-foreground">
                      {type.description}
                    </p>
                  </div>
                  <Switch
                    id={type.key}
                    checked={settings[type.key]}
                    onCheckedChange={(checked) =>
                      handleSettingChange(type.key, checked)
                    }
                    disabled={!settings.email_enabled}
                  />
                </div>
              ))}
            </CardContent>
          </Card>

          {/* Save Button for Settings Tab */}
          <div className="flex justify-end">
            <Button
              onClick={handleSaveAll}
              disabled={isSaving}
              size="lg"
              className="min-w-[200px]"
            >
              {isSaving ? (
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
              ) : (
                <Save className="h-4 w-4 mr-2" />
              )}
              Save All Settings
            </Button>
          </div>
        </TabsContent>

        {/* Email Provider Tab - Admin Only */}
        {canManageEmailProvider(user) && (
          <TabsContent value="provider" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2">
                  <Settings className="h-5 w-5" />
                  Email Provider Configuration
                </CardTitle>
                <CardDescription>
                  Configure your email service provider settings
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="space-y-2">
                  <Label htmlFor="provider">Email Provider</Label>
                  <Select
                    value={providerSettings.provider}
                    onValueChange={(value: any) =>
                      handleProviderChange('provider', value)
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="smtp">SMTP Server</SelectItem>
                      <SelectItem value="mailersend">MailerSend</SelectItem>
                      <SelectItem value="sendgrid">SendGrid</SelectItem>
                      <SelectItem value="ses">Amazon SES</SelectItem>
                      <SelectItem value="resend">Resend</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {/* SMTP Settings */}
                {providerSettings.provider === 'smtp' && (
                  <div className="space-y-4 p-4 border rounded-lg">
                    <h4 className="font-medium">SMTP Configuration</h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label htmlFor="smtp_host">SMTP Host</Label>
                        <Input
                          id="smtp_host"
                          value={providerSettings.smtp_host || ''}
                          onChange={(e) =>
                            handleProviderChange('smtp_host', e.target.value)
                          }
                          placeholder="smtp.gmail.com"
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="smtp_port">SMTP Port</Label>
                        <Input
                          id="smtp_port"
                          type="number"
                          value={providerSettings.smtp_port || 587}
                          onChange={(e) =>
                            handleProviderChange(
                              'smtp_port',
                              parseInt(e.target.value)
                            )
                          }
                        />
                      </div>
                    </div>
                    <div className="space-y-4">
                      <div className="flex items-center space-x-2">
                        <Switch
                          id="smtp_secure"
                          checked={providerSettings.smtp_secure || false}
                          onCheckedChange={(checked) =>
                            handleProviderChange('smtp_secure', checked)
                          }
                        />
                        <Label htmlFor="smtp_secure">Use SSL/TLS</Label>
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="smtp_user">Username</Label>
                        <Input
                          id="smtp_user"
                          value={providerSettings.smtp_user || ''}
                          onChange={(e) =>
                            handleProviderChange('smtp_user', e.target.value)
                          }
                          placeholder="your-email@gmail.com"
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="smtp_pass">Password/App Password</Label>
                        <Input
                          id="smtp_pass"
                          type="password"
                          value={providerSettings.smtp_pass || ''}
                          onChange={(e) =>
                            handleProviderChange('smtp_pass', e.target.value)
                          }
                          placeholder="your-password"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* API Key Providers */}
                {(providerSettings.provider === 'mailersend' ||
                  providerSettings.provider === 'sendgrid' ||
                  providerSettings.provider === 'resend') && (
                  <div className="space-y-4 p-4 border rounded-lg">
                    <h4 className="font-medium">
                      {providerSettings.provider === 'mailersend' &&
                        'MailerSend'}
                      {providerSettings.provider === 'sendgrid' && 'SendGrid'}
                      {providerSettings.provider === 'resend' && 'Resend'}{' '}
                      Configuration
                    </h4>

                    {providerSettings.provider === 'mailersend' && (
                      <Alert>
                        <Mail className="h-4 w-4" />
                        <AlertDescription>
                          <strong>Important:</strong> MailerSend requires you to
                          verify your domain first. The "From Email Address"
                          must use a verified domain from your MailerSend
                          account.{' '}
                          <a
                            href="https://www.mailersend.com/help/how-to-verify-a-domain"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="underline"
                          >
                            Learn how to verify domains
                          </a>
                        </AlertDescription>
                      </Alert>
                    )}

                    <div className="space-y-2">
                      <Label htmlFor="api_key">API Key</Label>
                      <Input
                        id="api_key"
                        type="password"
                        value={providerSettings.api_key || ''}
                        onChange={(e) =>
                          handleProviderChange('api_key', e.target.value)
                        }
                        placeholder={
                          providerSettings.provider === 'mailersend'
                            ? 'your-mailersend-api-key'
                            : 'your-api-key'
                        }
                      />
                      {providerSettings.provider === 'mailersend' && (
                        <p className="text-xs text-muted-foreground">
                          Get your API key from{' '}
                          <a
                            href="https://app.mailersend.com/api-tokens"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-primary hover:underline"
                          >
                            MailerSend Dashboard → API Tokens
                          </a>
                        </p>
                      )}
                    </div>

                    {/* MailerSend Templates */}
                    {providerSettings.provider === 'mailersend' && (
                      <div className="space-y-4 mt-4 pt-4 border-t">
                        <div className="flex items-start justify-between">
                          <div className="space-y-1">
                            <h4 className="text-sm font-medium">
                              Email Templates (Optional)
                            </h4>
                            <p className="text-xs text-muted-foreground">
                              Use MailerSend templates instead of HTML. Leave
                              empty to use built-in HTML templates.
                            </p>
                          </div>
                          <a
                            href="https://app.mailersend.com/email-templates"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs text-primary hover:underline whitespace-nowrap"
                          >
                            Manage Templates →
                          </a>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div className="space-y-2">
                            <Label
                              htmlFor="mailersend_template_test_email"
                              className="text-xs"
                            >
                              Test Email Template
                            </Label>
                            <Input
                              id="mailersend_template_test_email"
                              value={
                                providerSettings.mailersend_template_test_email ||
                                ''
                              }
                              onChange={(e) =>
                                handleProviderChange(
                                  'mailersend_template_test_email',
                                  e.target.value
                                )
                              }
                              placeholder="Template ID (optional)"
                              className="h-9 text-sm"
                            />
                          </div>

                          <div className="space-y-2">
                            <Label
                              htmlFor="mailersend_template_bug_assigned"
                              className="text-xs"
                            >
                              Bug Assigned Template
                            </Label>
                            <Input
                              id="mailersend_template_bug_assigned"
                              value={
                                providerSettings.mailersend_template_bug_assigned ||
                                ''
                              }
                              onChange={(e) =>
                                handleProviderChange(
                                  'mailersend_template_bug_assigned',
                                  e.target.value
                                )
                              }
                              placeholder="Template ID (optional)"
                              className="h-9 text-sm"
                            />
                          </div>

                          <div className="space-y-2">
                            <Label
                              htmlFor="mailersend_template_bug_status_changed"
                              className="text-xs"
                            >
                              Status Changed Template
                            </Label>
                            <Input
                              id="mailersend_template_bug_status_changed"
                              value={
                                providerSettings.mailersend_template_bug_status_changed ||
                                ''
                              }
                              onChange={(e) =>
                                handleProviderChange(
                                  'mailersend_template_bug_status_changed',
                                  e.target.value
                                )
                              }
                              placeholder="Template ID (optional)"
                              className="h-9 text-sm"
                            />
                          </div>

                          <div className="space-y-2">
                            <Label
                              htmlFor="mailersend_template_bug_commented"
                              className="text-xs"
                            >
                              Bug Commented Template
                            </Label>
                            <Input
                              id="mailersend_template_bug_commented"
                              value={
                                providerSettings.mailersend_template_bug_commented ||
                                ''
                              }
                              onChange={(e) =>
                                handleProviderChange(
                                  'mailersend_template_bug_commented',
                                  e.target.value
                                )
                              }
                              placeholder="Template ID (optional)"
                              className="h-9 text-sm"
                            />
                          </div>

                          <div className="space-y-2">
                            <Label
                              htmlFor="mailersend_template_bug_created"
                              className="text-xs"
                            >
                              Bug Created Template
                            </Label>
                            <Input
                              id="mailersend_template_bug_created"
                              value={
                                providerSettings.mailersend_template_bug_created ||
                                ''
                              }
                              onChange={(e) =>
                                handleProviderChange(
                                  'mailersend_template_bug_created',
                                  e.target.value
                                )
                              }
                              placeholder="Template ID (optional)"
                              className="h-9 text-sm"
                            />
                          </div>

                          <div className="space-y-2">
                            <Label
                              htmlFor="mailersend_template_bug_updated"
                              className="text-xs"
                            >
                              Bug Updated Template
                            </Label>
                            <Input
                              id="mailersend_template_bug_updated"
                              value={
                                providerSettings.mailersend_template_bug_updated ||
                                ''
                              }
                              onChange={(e) =>
                                handleProviderChange(
                                  'mailersend_template_bug_updated',
                                  e.target.value
                                )
                              }
                              placeholder="Template ID (optional)"
                              className="h-9 text-sm"
                            />
                          </div>
                        </div>

                        <Alert>
                          <FileText className="h-4 w-4" />
                          <AlertDescription className="text-xs">
                            <strong>Template Variables:</strong> Use these in
                            your MailerSend templates:
                            <code className="text-xs ml-1">
                              {'{'}user_name{'}'}, {'{'}bug_title{'}'}, {'{'}
                              bug_id{'}'}, {'{'}bug_status{'}'},{'{'}bug_summary
                              {'}'}, {'{'}assigned_user{'}'}, {'{'}priority{'}'}
                              , {'{'}severity{'}'},{'{'}project_name{'}'}, {'{'}
                              report_date{'}'}, {'{'}bug_link{'}'}, {'{'}
                              notification_message{'}'}
                            </code>
                          </AlertDescription>
                        </Alert>
                      </div>
                    )}
                  </div>
                )}

                {/* Amazon SES */}
                {providerSettings.provider === 'ses' && (
                  <div className="space-y-4 p-4 border rounded-lg">
                    <h4 className="font-medium">Amazon SES Configuration</h4>
                    <Alert>
                      <Mail className="h-4 w-4" />
                      <AlertDescription>
                        Amazon SES requires AWS credentials and region
                        configuration. Please set AWS_ACCESS_KEY_ID,
                        AWS_SECRET_ACCESS_KEY, and AWS_REGION environment
                        variables on the server.
                      </AlertDescription>
                    </Alert>
                  </div>
                )}

                {/* From Email Settings */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="from_email">From Email Address</Label>
                    <Input
                      id="from_email"
                      type="email"
                      value={providerSettings.from_email}
                      onChange={(e) =>
                        handleProviderChange('from_email', e.target.value)
                      }
                      placeholder="noreply@yourcompany.com"
                    />
                    {providerSettings.provider === 'mailersend' && (
                      <p className="text-xs text-amber-600 dark:text-amber-400">
                        ⚠️ Must use a verified domain (e.g.,
                        noreply@your-verified-domain.com)
                      </p>
                    )}
                    {providerSettings.provider !== 'mailersend' && (
                      <p className="text-xs text-muted-foreground">
                        Email address that will appear as sender
                      </p>
                    )}
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="from_name">From Name</Label>
                    <Input
                      id="from_name"
                      value={providerSettings.from_name}
                      onChange={(e) =>
                        handleProviderChange('from_name', e.target.value)
                      }
                      placeholder="TrackWISE"
                    />
                    <p className="text-xs text-muted-foreground">
                      Display name for the sender
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Save Button for Provider Tab */}
            <div className="flex justify-end">
              <Button
                onClick={handleSaveProvider}
                disabled={updateProviderMutation.isPending}
                size="lg"
                className="min-w-[200px]"
              >
                {updateProviderMutation.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                ) : (
                  <Save className="h-4 w-4 mr-2" />
                )}
                Save Provider Settings
              </Button>
            </div>
          </TabsContent>
        )}

        {/* Email Templates Tab - Admin Only */}
        {canManageEmailTemplates(user) && (
          <TabsContent value="templates" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2">
                  <FileText className="h-5 w-5" />
                  Email Templates
                </CardTitle>
                <CardDescription>
                  Customize email templates for different notification types
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <Alert>
                  <Mail className="h-4 w-4" />
                  <AlertDescription>
                    This unified template is used for all bug notification
                    types. Available template variables: {'{user_name}'},{' '}
                    {'{project_name}'}, {'{bug_title}'}, {'{bug_id}'},{' '}
                    {'{bug_status}'}, {'{bug_summary}'}, {'{assigned_user}'},{' '}
                    {'{priority}'}, {'{severity}'}, {'{report_date}'},{' '}
                    {'{notification_message}'}, {'{bug_link}'}, {'{app_url}'},{' '}
                    {'{current_year}'}
                  </AlertDescription>
                </Alert>

                {/* Unified Email Template */}
                <div className="space-y-4 p-4 border rounded-lg">
                  <h4 className="font-medium">Unified Email Template</h4>
                  <p className="text-sm text-muted-foreground">
                    This template is used for all bug notifications (assigned,
                    status changed, commented, created, updated)
                  </p>

                  <div className="space-y-2">
                    <Label htmlFor="unified_subject">Subject Line</Label>
                    <Input
                      id="unified_subject"
                      value={templates.unified_subject}
                      onChange={(e) =>
                        handleTemplateChange('unified_subject', e.target.value)
                      }
                      placeholder="TrackWISE — Bug Notification: {bug_title}"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="unified_body">HTML Body</Label>
                    <Textarea
                      id="unified_body"
                      value={templates.unified_body}
                      onChange={(e) =>
                        handleTemplateChange('unified_body', e.target.value)
                      }
                      rows={20}
                      placeholder="Enter HTML template with variables..."
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="unified_text">Plain Text Body</Label>
                    <Textarea
                      id="unified_text"
                      value={templates.unified_text}
                      onChange={(e) =>
                        handleTemplateChange('unified_text', e.target.value)
                      }
                      rows={12}
                      placeholder="Enter plain text template with variables..."
                    />
                  </div>
                </div>

                <div className="flex justify-end">
                  <Button
                    size="sm"
                    onClick={handleSaveTemplates}
                    disabled={updateTemplatesMutation.isPending}
                  >
                    {updateTemplatesMutation.isPending ? (
                      <Loader2 className="h-4 w-4 animate-spin mr-2" />
                    ) : (
                      <Save className="h-4 w-4 mr-2" />
                    )}
                    Save Unified Template
                  </Button>
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        )}

        {/* Email Logs Tab - Admin Only */}
        {canViewNotificationLogs(user) && (
          <TabsContent value="logs" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2">
                  <List className="h-5 w-5" />
                  Email Delivery Logs
                </CardTitle>
                <CardDescription>
                  View email delivery history and status
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                {/* Filters */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 items-end">
                  <div className="space-y-2">
                    <Label htmlFor="status-filter">Status</Label>
                    <Select
                      value={logsFilters.status}
                      onValueChange={(value) =>
                        setLogsFilters((prev) => ({
                          ...prev,
                          status: value,
                          offset: 0,
                        }))
                      }
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue placeholder="All" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All</SelectItem>
                        <SelectItem value="delivered">Delivered</SelectItem>
                        <SelectItem value="bounced">Bounced</SelectItem>
                        <SelectItem value="failed">Failed</SelectItem>
                        <SelectItem value="pending">Pending</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="type-filter">Email Type</Label>
                    <Select
                      value={logsFilters.email_type}
                      onValueChange={(value) =>
                        setLogsFilters((prev) => ({
                          ...prev,
                          email_type: value,
                          offset: 0,
                        }))
                      }
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue placeholder="All" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All</SelectItem>
                        <SelectItem value="bug_assigned">
                          Bug Assigned
                        </SelectItem>
                        <SelectItem value="bug_status_changed">
                          Status Changed
                        </SelectItem>
                        <SelectItem value="bug_commented">
                          Bug Commented
                        </SelectItem>
                        <SelectItem value="bug_created">Bug Created</SelectItem>
                        <SelectItem value="bug_updated">Bug Updated</SelectItem>
                        <SelectItem value="test">Test Email</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => refetchLogs()}
                    disabled={logsLoading}
                    className="w-full sm:w-auto"
                  >
                    <RefreshCw
                      className={`h-4 w-4 mr-2 ${
                        logsLoading ? 'animate-spin' : ''
                      }`}
                    />
                    Refresh
                  </Button>
                </div>

                {/* Logs Table */}
                {logsLoading ? (
                  <div className="flex items-center justify-center p-8">
                    <Loader2 className="h-6 w-6 animate-spin" />
                  </div>
                ) : logsData?.logs?.length ? (
                  <div className="border rounded-lg overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="whitespace-nowrap min-w-[140px]">
                            Time
                          </TableHead>
                          <TableHead className="whitespace-nowrap min-w-[180px]">
                            Recipient
                          </TableHead>
                          <TableHead className="whitespace-nowrap min-w-[120px]">
                            Type
                          </TableHead>
                          <TableHead className="whitespace-nowrap min-w-[100px]">
                            Status
                          </TableHead>
                          <TableHead className="whitespace-nowrap min-w-[200px]">
                            Subject
                          </TableHead>
                          <TableHead className="whitespace-nowrap min-w-[200px]">
                            Message ID
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {logsData.logs.map((log: any) => (
                          <TableRow key={log.id}>
                            <TableCell className="text-sm whitespace-nowrap">
                              {new Date(log.created_at).toLocaleString()}
                            </TableCell>
                            <TableCell className="text-sm font-mono max-w-[180px] truncate">
                              {log.recipient_email}
                            </TableCell>
                            <TableCell>
                              <Badge
                                variant="outline"
                                className="text-xs whitespace-nowrap"
                              >
                                {log.email_type}
                              </Badge>
                            </TableCell>
                            <TableCell>
                              <Badge
                                variant={
                                  log.status === 'delivered'
                                    ? 'default'
                                    : log.status === 'bounced' ||
                                      log.status === 'failed'
                                    ? 'destructive'
                                    : 'secondary'
                                }
                                className="text-xs whitespace-nowrap"
                              >
                                {log.status}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-sm max-w-[200px] truncate">
                              {log.subject}
                            </TableCell>
                            <TableCell className="font-mono text-xs max-w-[200px] truncate">
                              {log.message_id}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                ) : (
                  <div className="text-center p-8 text-muted-foreground">
                    <Mail className="h-12 w-12 mx-auto mb-4 opacity-50" />
                    <p>No email logs found</p>
                    <p className="text-sm">
                      Email delivery logs will appear here
                    </p>
                  </div>
                )}

                {/* Pagination */}
                {logsData?.pagination && logsData.pagination.hasMore && (
                  <div className="flex justify-center">
                    <Button
                      variant="outline"
                      onClick={() =>
                        setLogsFilters((prev) => ({
                          ...prev,
                          offset: prev.offset + prev.limit,
                        }))
                      }
                    >
                      Load More
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}

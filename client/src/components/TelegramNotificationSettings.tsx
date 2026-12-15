import { useEffect, useState } from 'react';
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
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { api } from '@/lib/api';
import {
  canManageTelegramProvider,
  canViewNotificationLogs,
} from '@/lib/permissions';
import {
  Loader2,
  Send,
  TestTube,
  Save,
  Settings,
  MessageSquare,
  List,
  Filter,
  RefreshCw,
  Bot,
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

interface TelegramSettings {
  telegram_user_id: string;
  telegram_username: string;
  telegram_chat_id: string;
  telegram_notifications_enabled: boolean;
}

interface TelegramProviderSettings {
  bot_token: string;
  bot_username: string;
  webhook_url: string;
  is_active: boolean;
  max_retries: number;
  retry_delay_seconds: number;
  rate_limit_per_minute: number;
}

interface TelegramAnalytics {
  statusCounts: Record<string, number>;
  typeCounts: Record<string, number>;
  totalMessages: number;
  successfulMessages: number;
  successRate: number;
  recentActivity: any[];
}

interface TelegramNotificationSettings {
  bug_assigned: boolean;
  bug_status_changed: boolean; // Status Dev Changed
  bug_status_qa_changed: boolean; // Status QA Changed
  bug_commented: boolean;
  bug_created: boolean;
  bug_updated: boolean;
  telegram_enabled: boolean;
}

export function TelegramNotificationSettings() {
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [userSettings, setUserSettings] = useState<TelegramSettings>({
    telegram_user_id: '',
    telegram_username: '',
    telegram_chat_id: '',
    telegram_notifications_enabled: true,
  });

  const [isConnecting, setIsConnecting] = useState(false);
  const [connectionPollInterval, setConnectionPollInterval] =
    useState<NodeJS.Timeout | null>(null);

  const [providerSettings, setProviderSettings] =
    useState<TelegramProviderSettings>({
      bot_token: '',
      bot_username: '',
      webhook_url: '',
      is_active: false,
      max_retries: 3,
      retry_delay_seconds: 30,
      rate_limit_per_minute: 30,
    });

  const [notificationSettings, setNotificationSettings] =
    useState<TelegramNotificationSettings>({
      bug_assigned: true,
      bug_status_changed: true, // Status Dev Changed
      bug_status_qa_changed: true, // Status QA Changed
      bug_commented: true,
      bug_created: false,
      bug_updated: false,
      telegram_enabled: true,
    });

  // ✅ FIX Bug #4: Auto-refresh Telegram settings every 30 seconds
  useEffect(() => {
    const interval = setInterval(() => {
      console.log(
        '[TelegramSettings] Auto-refreshing notification settings...'
      );

      // Invalidate all Telegram-related queries
      queryClient.invalidateQueries({
        queryKey: ['telegram-notification-settings'],
      });
      queryClient.invalidateQueries({
        queryKey: ['telegram-user-settings'],
      });
      queryClient.invalidateQueries({
        queryKey: ['user'],
      });

      console.log('[TelegramSettings] Queries invalidated for auto-refresh');
    }, 30000); // 30 seconds

    return () => clearInterval(interval);
  }, [queryClient]);

  // Fetch current user Telegram settings
  const { data: userSettingsData, isLoading: userSettingsLoading } = useQuery({
    queryKey: ['telegram-user-settings', user?.id],
    queryFn: async () => {
      const response = await api.getTelegramUserSettings();
      if (!response.success || !response.data) {
        throw new Error(
          response.message || 'Failed to fetch Telegram settings'
        );
      }
      return response.data;
    },
    enabled: !!user,
  });

  // Fetch Telegram provider settings (bot config) - Admin only
  const { data: providerData, isLoading: providerLoading } = useQuery({
    queryKey: ['telegram-provider-settings'],
    queryFn: async () => {
      console.log('🔄 Fetching provider settings...');
      const response = await api.getTelegramProviderSettings();
      console.log('📦 Provider settings response:', response);
      if (!response.success) {
        // If failed, return empty defaults instead of throwing
        console.warn('⚠️ Provider settings fetch failed, using defaults');
        return {
          bot_token: '',
          bot_username: '',
          webhook_url: '',
          is_active: false,
          max_retries: 3,
          retry_delay_seconds: 30,
          rate_limit_per_minute: 30,
        };
      }
      // Ensure we have a valid data object with all required fields
      const data = response.data || {};
      const normalizedData = {
        bot_token: data.bot_token || '',
        bot_username: data.bot_username || '',
        webhook_url: data.webhook_url || '',
        is_active: Boolean(data.is_active),
        max_retries: data.max_retries || 3,
        retry_delay_seconds: data.retry_delay_seconds || 30,
        rate_limit_per_minute: data.rate_limit_per_minute || 30,
      };
      console.log(
        '✅ Provider settings loaded and normalized:',
        normalizedData
      );
      return normalizedData;
    },
    // Fetch provider settings for all authenticated users so non-admins
    // can read the bot username and connect their account. Admin-only
    // actions (saving provider settings) are still gated by
    // `canManageTelegramProvider` elsewhere in the UI.
    enabled: !!user,
    retry: 1, // Retry once if failed
    staleTime: 5 * 60 * 1000, // Cache for 5 minutes
  });

  // Fetch Telegram logs - Admin only
  const [logsFilters, setLogsFilters] = useState({
    status: 'all',
    messageType: 'all',
    limit: 50,
    offset: 0,
  });

  const {
    data: logsResponse,
    isLoading: logsLoading,
    refetch: refetchLogs,
  } = useQuery({
    queryKey: ['telegram-logs', logsFilters],
    queryFn: async () => {
      const response = await api.getTelegramLogs(logsFilters);
      if (!response.success) {
        throw new Error(response.message || 'Failed to fetch Telegram logs');
      }
      // API returns { success: true, data: [...logs], pagination: {...} }
      return {
        logs: response.data || [],
        pagination: response.pagination || { total: 0, page: 1, totalPages: 0 },
      };
    },
    enabled: !!user && canViewNotificationLogs(user),
    retry: false, // Don't retry on permission errors
  });

  const logsData = logsResponse;

  // Fetch Telegram analytics - Admin only
  const { data: analyticsData, isLoading: analyticsLoading } = useQuery({
    queryKey: ['telegram-analytics'],
    queryFn: async () => {
      const response = await api.getTelegramAnalytics();
      if (!response.success || !response.data) {
        throw new Error(
          response.message || 'Failed to fetch Telegram analytics'
        );
      }
      return response.data;
    },
    enabled: !!user && canManageTelegramProvider(user),
    retry: false, // Don't retry on permission errors
  });

  // Fetch Telegram notification settings
  const {
    data: notificationSettingsData,
    isLoading: notificationSettingsLoading,
    error: notificationSettingsError,
    isError: notificationSettingsIsError,
  } = useQuery({
    queryKey: ['telegram-notification-settings', user?.id],
    queryFn: async () => {
      console.log('🔄 Fetching notification settings from API...');
      const response = await api.getTelegramNotificationSettings();
      console.log('📦 API Response:', response);
      if (!response.success || !response.data) {
        console.error('❌ API Error:', response.message);
        throw new Error(
          response.message || 'Failed to fetch notification settings'
        );
      }
      // Normalize all fields to boolean
      const normalizedData = {
        bug_assigned: Boolean(response.data.bug_assigned),
        bug_status_changed: Boolean(response.data.bug_status_changed),
        bug_status_qa_changed: Boolean(response.data.bug_status_qa_changed),
        bug_commented: Boolean(response.data.bug_commented),
        bug_created: Boolean(response.data.bug_created),
        bug_updated: Boolean(response.data.bug_updated),
        telegram_enabled: Boolean(response.data.telegram_enabled),
        is_connected: response.data.is_connected,
        telegram_username: response.data.telegram_username,
      };
      console.log(
        '✅ Got notification settings data (normalized):',
        normalizedData
      );
      return normalizedData;
    },
    enabled: !!user,
  });

  // Log query state for debugging
  useEffect(() => {
    console.log('📊 Notification Settings Query State:', {
      isLoading: notificationSettingsLoading,
      isError: notificationSettingsIsError,
      error: notificationSettingsError,
      hasData: !!notificationSettingsData,
      data: notificationSettingsData,
    });
  }, [
    notificationSettingsLoading,
    notificationSettingsIsError,
    notificationSettingsError,
    notificationSettingsData,
  ]);

  // Update user settings when data is loaded
  useEffect(() => {
    if (userSettingsData) {
      setUserSettings(userSettingsData);
    }
  }, [userSettingsData]);

  useEffect(() => {
    if (providerData) {
      console.log('📥 Provider data loaded, updating state:', providerData);
      // Only update if we have valid data - directly set the state
      setProviderSettings({
        bot_token: providerData.bot_token || '',
        bot_username: providerData.bot_username || '',
        webhook_url: providerData.webhook_url || '',
        is_active: Boolean(providerData.is_active),
        max_retries: providerData.max_retries || 3,
        retry_delay_seconds: providerData.retry_delay_seconds || 30,
        rate_limit_per_minute: providerData.rate_limit_per_minute || 30,
      });
      console.log('✅ Updated provider settings from server data');
    }
  }, [providerData]);

  // Debug: Log provider settings state
  useEffect(() => {
    console.log('🔍 Provider Settings State:', {
      providerSettings,
      providerData,
      hasLocalBotUsername: !!providerSettings.bot_username,
      hasProviderDataBotUsername: !!providerData?.bot_username,
      isProviderLoading: providerLoading,
    });
  }, [providerSettings, providerData, providerLoading]);

  // Update notification settings when data is loaded
  useEffect(() => {
    if (notificationSettingsData) {
      console.log(
        '📥 Loading notification settings:',
        notificationSettingsData
      );
      setNotificationSettings({
        bug_assigned:
          notificationSettingsData.bug_assigned === 1 ||
          notificationSettingsData.bug_assigned === true,
        bug_status_changed:
          notificationSettingsData.bug_status_changed === 1 ||
          notificationSettingsData.bug_status_changed === true,
        bug_status_qa_changed:
          notificationSettingsData.bug_status_qa_changed === 1 ||
          notificationSettingsData.bug_status_qa_changed === true,
        bug_commented:
          notificationSettingsData.bug_commented === 1 ||
          notificationSettingsData.bug_commented === true,
        bug_created:
          notificationSettingsData.bug_created === 1 ||
          notificationSettingsData.bug_created === true,
        bug_updated:
          notificationSettingsData.bug_updated === 1 ||
          notificationSettingsData.bug_updated === true,
        telegram_enabled:
          notificationSettingsData.telegram_enabled === 1 ||
          notificationSettingsData.telegram_enabled === true,
      });
      console.log('✅ Notification settings loaded');
    }
  }, [notificationSettingsData]);

  // Update user settings mutation
  const updateUserSettingsMutation = useMutation({
    mutationFn: async (newSettings: TelegramSettings) => {
      const response = await api.updateTelegramUserSettings(newSettings);
      if (!response.success) {
        throw new Error(
          response.message || 'Failed to update Telegram settings'
        );
      }
      return response;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ['telegram-user-settings', user?.id],
      });
      // Also invalidate notification settings and user to sync
      queryClient.invalidateQueries({
        queryKey: ['telegram-notification-settings', user?.id],
      });
      queryClient.invalidateQueries({
        queryKey: ['user'],
      });
      toast({
        title: 'Success',
        description: 'Telegram settings updated successfully',
      });
    },
    onError: (error: any) => {
      toast({
        title: 'Error',
        description: error.message || 'Failed to update Telegram settings',
        variant: 'destructive',
      });
    },
  });

  // Update provider settings mutation
  const updateProviderMutation = useMutation({
    mutationFn: async (newSettings: TelegramProviderSettings) => {
      const response = await api.updateTelegramProviderSettings(newSettings);
      if (!response.success) {
        throw new Error(
          response.message || 'Failed to update provider settings'
        );
      }
      return response;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ['telegram-provider-settings'],
      });
      toast({
        title: 'Success',
        description: 'Telegram provider settings updated successfully',
      });
    },
    onError: (error: any) => {
      toast({
        title: 'Error',
        description: error.message || 'Failed to update provider settings',
        variant: 'destructive',
      });
    },
  });

  // Test Telegram message mutation
  const testTelegramMutation = useMutation({
    mutationFn: async (testData: {
      telegram_user_id?: string;
      telegram_chat_id?: string;
      message: string;
    }) => {
      const response = await api.testTelegramMessage(testData);
      if (!response.success) {
        throw new Error(response.message || 'Failed to send test message');
      }
      return response;
    },
    onSuccess: () => {
      toast({
        title: 'Test Message Sent',
        description: 'A test message has been sent to Telegram',
      });
      refetchLogs();
    },
    onError: (error: any) => {
      toast({
        title: 'Test Message Failed',
        description: error.message || 'Failed to send test message',
        variant: 'destructive',
      });
    },
  });

  // Expose testTelegramMessage function for button handler
  const handleTestTelegramMessage = (testData: {
    telegram_user_id?: string;
    telegram_chat_id?: string;
    message: string;
  }) => {
    testTelegramMutation.mutate(testData);
  };

  // Update notification settings mutation
  const updateNotificationSettingsMutation = useMutation({
    mutationFn: async (newSettings: TelegramNotificationSettings) => {
      console.log(
        '🚀 Mutation: Sending notification settings to API:',
        newSettings
      );
      const response =
        await api.updateTelegramNotificationSettings(newSettings);
      console.log('📥 Mutation: API Response:', response);
      if (!response.success) {
        console.error('❌ Mutation: API Error:', response.message);
        throw new Error(
          response.message || 'Failed to update notification settings'
        );
      }
      console.log('✅ Mutation: Successfully updated notification settings');
      return response;
    },
    onSuccess: () => {
      console.log('🎉 Mutation Success: Invalidating queries...');
      queryClient.invalidateQueries({
        queryKey: ['telegram-notification-settings', user?.id],
      });
      // Also invalidate user settings and /api/me to sync across all components
      queryClient.invalidateQueries({
        queryKey: ['telegram-user-settings', user?.id],
      });
      queryClient.invalidateQueries({
        queryKey: ['user'],
      });
      console.log('✅ Queries invalidated, data will refetch');
      toast({
        title: 'Success',
        description: 'Telegram notification settings updated successfully',
      });
    },
    onError: (error: any) => {
      console.error('❌ Mutation Error:', error);
      toast({
        title: 'Error',
        description: error.message || 'Failed to update notification settings',
        variant: 'destructive',
      });
    },
  });

  const handleUserSettingChange = (key: keyof TelegramSettings, value: any) => {
    setUserSettings((prev) => ({
      ...prev,
      [key]: value,
    }));
  };

  const handleProviderChange = (
    key: keyof TelegramProviderSettings,
    value: any
  ) => {
    setProviderSettings((prev) => ({
      ...prev,
      [key]: value,
    }));
  };

  const handleNotificationChange = (
    key: keyof TelegramNotificationSettings,
    value: any
  ) => {
    setNotificationSettings((prev) => ({
      ...prev,
      [key]: value,
    }));
  };

  const handleSaveUserSettings = () => {
    updateUserSettingsMutation.mutate(userSettings);
  };

  const handleNotificationSettingChange = (
    key: keyof TelegramNotificationSettings,
    value: boolean
  ) => {
    console.log(`🔄 Toggle ${key} to ${value}`);
    setNotificationSettings((prev) => {
      const newSettings = {
        ...prev,
        [key]: value,
      };
      console.log('📝 New notification settings state:', newSettings);
      return newSettings;
    });
  };

  const handleSaveNotificationSettings = () => {
    console.log('💾 Saving notification settings:', notificationSettings);

    // Only send notification type preferences, NOT telegram_enabled
    // telegram_enabled is controlled in My Settings tab
    const preferencesOnly = {
      bug_created: notificationSettings.bug_created,
      bug_assigned: notificationSettings.bug_assigned,
      bug_status_changed: notificationSettings.bug_status_changed,
      bug_status_qa_changed: notificationSettings.bug_status_qa_changed,
      bug_commented: notificationSettings.bug_commented,
      bug_updated: notificationSettings.bug_updated,
      // Do NOT send telegram_enabled here - it's managed in My Settings
    };

    console.log(
      '📤 Sending only preferences (without telegram_enabled):',
      preferencesOnly
    );
    updateNotificationSettingsMutation.mutate(
      preferencesOnly as TelegramNotificationSettings
    );
  };

  const handleSaveProvider = () => {
    // Validate mandatory fields when bot is active
    if (providerSettings.is_active) {
      if (
        !providerSettings.bot_token ||
        providerSettings.bot_token.trim() === ''
      ) {
        toast({
          title: 'Validation Error',
          description: 'Bot Token is required when Telegram Bot is enabled',
          variant: 'destructive',
        });
        return;
      }
      if (
        !providerSettings.bot_username ||
        providerSettings.bot_username.trim() === ''
      ) {
        toast({
          title: 'Validation Error',
          description: 'Bot Username is required when Telegram Bot is enabled',
          variant: 'destructive',
        });
        return;
      }
    }
    updateProviderMutation.mutate(providerSettings);
  };

  const handleConnectTelegram = async () => {
    try {
      setIsConnecting(true);

      // Generate secure connection token
      const tokenResponse = await api.generateTelegramConnectToken();

      if (!tokenResponse.success || !tokenResponse.data?.token) {
        throw new Error('Failed to generate connection token');
      }

      const token = tokenResponse.data.token;
      const botUsername =
        providerSettings.bot_username || providerData?.bot_username;

      if (!botUsername) {
        toast({
          title: 'Error',
          description:
            'Bot username not configured. Please contact your admin.',
          variant: 'destructive',
        });
        setIsConnecting(false);
        return;
      }

      // Create Telegram deep link with token
      const telegramUrl = `https://t.me/${botUsername.replace(
        '@',
        ''
      )}?start=${token}`;

      // Open Telegram in new tab
      window.open(telegramUrl, '_blank');

      toast({
        title: 'Opening Telegram...',
        description: 'Click "START" in Telegram to complete connection.',
      });

      // Start polling for connection status (every 2 seconds for 60 seconds)
      let pollCount = 0;
      const maxPolls = 30; // 30 * 2s = 60 seconds

      const interval = setInterval(async () => {
        pollCount++;

        // Refetch user settings to check if connected
        const settingsResponse = await api.getTelegramUserSettings();

        if (
          settingsResponse.success &&
          settingsResponse.data?.telegram_user_id
        ) {
          // Connected!
          clearInterval(interval);
          setConnectionPollInterval(null);
          setIsConnecting(false);

          // Refresh data
          queryClient.invalidateQueries({
            queryKey: ['telegram-user-settings', user?.id],
          });

          toast({
            title: 'Connected!',
            description:
              'Your Telegram account has been successfully connected.',
          });
        } else if (pollCount >= maxPolls) {
          // Timeout
          clearInterval(interval);
          setConnectionPollInterval(null);
          setIsConnecting(false);

          toast({
            title: 'Connection Timeout',
            description:
              'Please try again or contact support if the issue persists.',
            variant: 'destructive',
          });
        }
      }, 2000);

      setConnectionPollInterval(interval);
    } catch (error: any) {
      console.error('Connect error:', error);
      setIsConnecting(false);

      toast({
        title: 'Connection Error',
        description: error.message || 'Failed to initiate connection',
        variant: 'destructive',
      });
    }
  };

  // Cleanup polling on unmount
  useEffect(() => {
    return () => {
      if (connectionPollInterval) {
        clearInterval(connectionPollInterval);
      }
    };
  }, [connectionPollInterval]);

  const handleTestMessage = () => {
    // Use device's local time
    const now = new Date();

    // Format: DD/MM/YYYY HH:mm:ss (no comma, use colon for time)
    const day = String(now.getDate()).padStart(2, '0');
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const year = now.getFullYear();
    const hours = String(now.getHours()).padStart(2, '0');
    const minutes = String(now.getMinutes()).padStart(2, '0');
    const seconds = String(now.getSeconds()).padStart(2, '0');
    const formattedTime = `${day}/${month}/${year} ${hours}:${minutes}:${seconds}`;

    const testData: {
      telegram_user_id?: string;
      telegram_chat_id?: string;
      message: string;
    } = {
      message: `🧪 Test message from TrackWISE\n\nUser: ${
        user?.username || 'Unknown'
      }\n\n🕐 Sent at: ${formattedTime}`,
    };

    if (userSettings.telegram_chat_id) {
      testData.telegram_chat_id = userSettings.telegram_chat_id;
    } else if (userSettings.telegram_user_id) {
      testData.telegram_user_id = userSettings.telegram_user_id;
    }

    testTelegramMutation.mutate(testData);
  };

  const isLoading =
    userSettingsLoading ||
    providerLoading ||
    analyticsLoading ||
    notificationSettingsLoading;

  // ✅ FIX Bug #4: Manual refresh handler
  const [isRefreshing, setIsRefreshing] = useState(false);

  const handleManualRefresh = async () => {
    setIsRefreshing(true);

    try {
      console.log('[TelegramSettings] Manual refresh triggered');

      await queryClient.invalidateQueries({
        queryKey: ['telegram-notification-settings'],
      });
      await queryClient.invalidateQueries({
        queryKey: ['telegram-user-settings'],
      });
      await queryClient.invalidateQueries({
        queryKey: ['user'],
      });

      toast({
        title: 'Settings refreshed',
        description: 'Telegram notification settings updated from server',
      });

      console.log('[TelegramSettings] Manual refresh completed');
    } catch (error) {
      console.error('[TelegramSettings] Refresh failed:', error);
      toast({
        title: 'Refresh failed',
        description: 'Failed to refresh settings. Please try again.',
        variant: 'destructive',
      });
    } finally {
      setIsRefreshing(false);
    }
  };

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
          <h2 className="text-xl md:text-2xl font-bold">
            Telegram Notifications
          </h2>
          <p className="text-sm md:text-base text-muted-foreground">
            Configure Telegram notifications and bot settings
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={handleManualRefresh}
            disabled={isRefreshing}
            title="Refresh settings from server"
          >
            <RefreshCw
              className={`h-4 w-4 ${isRefreshing ? 'animate-spin' : ''}`}
            />
            <span className="hidden sm:inline ml-2">Refresh</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleTestMessage}
            disabled={
              testTelegramMutation.isPending ||
              (!userSettings.telegram_chat_id && !userSettings.telegram_user_id)
            }
          >
            {testTelegramMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin mr-2" />
            ) : (
              <TestTube className="h-4 w-4 mr-2" />
            )}
            <span className="hidden sm:inline">Test Message</span>
            <span className="sm:hidden">Test</span>
          </Button>
        </div>
      </div>

      <Tabs defaultValue="settings" className="space-y-4 md:space-y-6">
        <TabsList className="grid w-full grid-cols-3 lg:grid-cols-5 gap-1 h-auto p-1">
          <TabsTrigger
            value="settings"
            className="text-[10px] sm:text-xs md:text-sm px-1 sm:px-3"
          >
            <span className="hidden sm:inline">My Settings</span>
            <span className="sm:hidden">My</span>
          </TabsTrigger>
          <TabsTrigger
            value="preferences"
            className="text-[10px] sm:text-xs md:text-sm px-1 sm:px-3"
          >
            <span className="hidden lg:inline">Notification Preferences</span>
            <span className="hidden sm:inline lg:hidden">Preferences</span>
            <span className="sm:hidden">Pref</span>
          </TabsTrigger>
          {canManageTelegramProvider(user) && (
            <TabsTrigger
              value="provider"
              className="text-[10px] sm:text-xs md:text-sm px-1 sm:px-3"
            >
              <span className="hidden sm:inline">Bot</span>
              <span className="sm:hidden">Bot</span>
            </TabsTrigger>
          )}
          {canManageTelegramProvider(user) && (
            <TabsTrigger
              value="analytics"
              className="text-[10px] sm:text-xs md:text-sm px-1 sm:px-3"
            >
              <span className="hidden sm:inline">Analytics</span>
              <span className="sm:hidden">Ana</span>
            </TabsTrigger>
          )}
          {canViewNotificationLogs(user) && (
            <TabsTrigger
              value="logs"
              className="text-[10px] sm:text-xs md:text-sm px-1 sm:px-3"
            >
              <span className="hidden sm:inline">Logs</span>
              <span className="sm:hidden">Log</span>
            </TabsTrigger>
          )}
        </TabsList>

        {/* User Settings Tab */}
        <TabsContent value="settings" className="space-y-4 md:space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base md:text-lg">
                Telegram Integration
              </CardTitle>
              <CardDescription className="text-sm">
                Connect your Telegram account to receive notifications
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 md:space-y-6">
              <Alert>
                <Bot className="h-4 w-4" />
                <AlertDescription className="text-sm">
                  Click "Connect to Telegram" below to automatically link your
                  account. You'll be redirected to Telegram where you just need
                  to click "START" - your User ID and Chat ID will be filled
                  automatically!
                </AlertDescription>
              </Alert>

              {/* Connection Status & Connect Button */}
              <div className="rounded-lg border p-4 space-y-4">
                {userSettings.telegram_user_id &&
                userSettings.telegram_chat_id ? (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <div className="h-2 w-2 rounded-full bg-green-500" />
                      <span className="text-sm font-medium text-green-600">
                        Connected
                      </span>
                    </div>
                    <div className="text-xs text-muted-foreground space-y-1">
                      <div>User ID: {userSettings.telegram_user_id}</div>
                      <div>Chat ID: {userSettings.telegram_chat_id}</div>
                      {userSettings.telegram_username && (
                        <div>Username: {userSettings.telegram_username}</div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <div className="h-2 w-2 rounded-full bg-gray-400" />
                      <span className="text-sm font-medium text-muted-foreground">
                        Not Connected
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Connect your Telegram account to receive notifications
                    </p>
                  </div>
                )}

                <Button
                  variant={
                    userSettings.telegram_user_id ? 'outline' : 'default'
                  }
                  size="sm"
                  onClick={handleConnectTelegram}
                  disabled={
                    isConnecting ||
                    providerLoading ||
                    // Check both local state and API data for bot_username
                    ((!providerSettings.bot_username ||
                      providerSettings.bot_username.trim() === '') &&
                      (!providerData?.bot_username ||
                        providerData.bot_username.trim() === ''))
                  }
                  className="w-full"
                >
                  {isConnecting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin mr-2" />
                      Waiting for connection...
                    </>
                  ) : providerLoading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin mr-2" />
                      Loading bot info...
                    </>
                  ) : userSettings.telegram_user_id ? (
                    <>
                      <RefreshCw className="h-4 w-4 mr-2" />
                      Reconnect to Telegram
                    </>
                  ) : (
                    <>
                      <MessageSquare className="h-4 w-4 mr-2" />
                      Connect to Telegram
                    </>
                  )}
                </Button>

                {(!providerSettings.bot_username ||
                  providerSettings.bot_username.trim() === '') &&
                  (!providerData?.bot_username ||
                    providerData.bot_username.trim() === '') && (
                    <p className="text-xs text-amber-600">
                      ⚠️ Bot username is required. Please ask admin to configure
                      it in Provider Settings.
                    </p>
                  )}
                {!providerSettings.is_active && (
                  <p className="text-xs text-muted-foreground">
                    ℹ️ Bot is not active, but you can still connect for future
                    use.
                  </p>
                )}
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-4">
                <div className="space-y-0.5">
                  <Label
                    htmlFor="telegram-enabled"
                    className="text-sm md:text-base"
                  >
                    Enable Telegram Notifications
                  </Label>
                  <p className="text-xs md:text-sm text-muted-foreground">
                    Receive bug notifications via Telegram
                  </p>
                </div>
                <Switch
                  id="telegram-enabled"
                  checked={userSettings.telegram_notifications_enabled}
                  onCheckedChange={(checked) =>
                    handleUserSettingChange(
                      'telegram_notifications_enabled',
                      checked
                    )
                  }
                />
              </div>

              {/* Manual Fields (read-only if connected via button) */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label
                    htmlFor="telegram_user_id"
                    className="text-sm md:text-base"
                  >
                    Telegram User ID
                  </Label>
                  <Input
                    id="telegram_user_id"
                    value={userSettings.telegram_user_id || ''}
                    onChange={(e) =>
                      handleUserSettingChange(
                        'telegram_user_id',
                        e.target.value
                      )
                    }
                    placeholder="Auto-filled after connecting"
                    readOnly={!!userSettings.telegram_user_id}
                  />
                  <p className="text-xs text-muted-foreground">
                    {userSettings.telegram_user_id
                      ? 'Your unique Telegram user identifier'
                      : 'Will be filled automatically when you connect'}
                  </p>
                </div>
                <div className="space-y-2">
                  <Label
                    htmlFor="telegram_username"
                    className="text-sm md:text-base"
                  >
                    Telegram Username
                  </Label>
                  <Input
                    id="telegram_username"
                    value={userSettings.telegram_username || ''}
                    onChange={(e) =>
                      handleUserSettingChange(
                        'telegram_username',
                        e.target.value
                      )
                    }
                    placeholder="@username (optional)"
                  />
                  <p className="text-xs text-muted-foreground">
                    Your Telegram username (optional)
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <Label
                  htmlFor="telegram_chat_id"
                  className="text-sm md:text-base"
                >
                  Chat ID
                </Label>
                <Input
                  id="telegram_chat_id"
                  value={userSettings.telegram_chat_id || ''}
                  onChange={(e) =>
                    handleUserSettingChange('telegram_chat_id', e.target.value)
                  }
                  placeholder="Auto-filled after connecting"
                  readOnly={!!userSettings.telegram_chat_id}
                />
                <p className="text-xs text-muted-foreground">
                  {userSettings.telegram_chat_id
                    ? 'The chat ID where you receive notifications'
                    : 'Will be filled automatically when you connect'}
                </p>
              </div>

              <div className="flex justify-end">
                <Button
                  size="sm"
                  onClick={handleSaveUserSettings}
                  disabled={updateUserSettingsMutation.isPending}
                  className="w-full sm:w-auto"
                >
                  {updateUserSettingsMutation.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin mr-2" />
                  ) : (
                    <Save className="h-4 w-4 mr-2" />
                  )}
                  Save Settings
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Bot Configuration Tab - Admin Only */}
        {canManageTelegramProvider(user) && (
          <TabsContent value="provider" className="space-y-4 md:space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="text-base md:text-lg flex items-center gap-2">
                  <Settings className="h-5 w-5" />
                  Telegram Bot Configuration
                </CardTitle>
                <CardDescription className="text-sm">
                  Configure your Telegram bot for sending notifications
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 md:space-y-6">
                <Alert>
                  <Bot className="h-4 w-4" />
                  <AlertDescription className="text-sm">
                    To set up Telegram notifications, create a bot with
                    @BotFather on Telegram, get the bot token, and configure the
                    webhook URL to point to your server.
                  </AlertDescription>
                </Alert>

                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-4">
                  <div className="space-y-0.5">
                    <Label
                      htmlFor="bot-active"
                      className="text-sm md:text-base"
                    >
                      Enable Telegram Bot
                    </Label>
                    <p className="text-xs md:text-sm text-muted-foreground">
                      Turn on/off Telegram notifications for all users
                    </p>
                  </div>
                  <Switch
                    id="bot-active"
                    checked={providerSettings.is_active}
                    onCheckedChange={(checked) =>
                      handleProviderChange('is_active', checked)
                    }
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="bot_token" className="text-sm md:text-base">
                      Bot Token{' '}
                      {providerSettings.is_active && (
                        <span className="text-red-500">*</span>
                      )}
                    </Label>
                    <Input
                      id="bot_token"
                      type="password"
                      value={providerSettings.bot_token || ''}
                      onChange={(e) =>
                        handleProviderChange('bot_token', e.target.value)
                      }
                      placeholder="YOUR_BOT_TOKEN"
                      className={
                        providerSettings.is_active &&
                        !providerSettings.bot_token
                          ? 'border-red-500'
                          : ''
                      }
                    />
                    <p className="text-xs text-muted-foreground">
                      Token provided by @BotFather{' '}
                      {providerSettings.is_active && '(required)'}
                    </p>
                  </div>
                  <div className="space-y-2">
                    <Label
                      htmlFor="bot_username"
                      className="text-sm md:text-base"
                    >
                      Bot Username{' '}
                      {providerSettings.is_active && (
                        <span className="text-red-500">*</span>
                      )}
                    </Label>
                    <Input
                      id="bot_username"
                      value={providerSettings.bot_username || ''}
                      onChange={(e) =>
                        handleProviderChange('bot_username', e.target.value)
                      }
                      placeholder="@your_bot"
                      className={
                        providerSettings.is_active &&
                        !providerSettings.bot_username
                          ? 'border-red-500'
                          : ''
                      }
                    />
                    <p className="text-xs text-muted-foreground">
                      Bot username without @{' '}
                      {providerSettings.is_active && '(required)'}
                    </p>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="webhook_url" className="text-sm md:text-base">
                    Webhook URL
                  </Label>
                  <Input
                    id="webhook_url"
                    type="password"
                    value={providerSettings.webhook_url || ''}
                    onChange={(e) =>
                      handleProviderChange('webhook_url', e.target.value)
                    }
                    placeholder="https://your-domain.com/api/telegram/webhook"
                  />
                  <p className="text-xs text-muted-foreground">
                    URL where Telegram will send updates (optional)
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="space-y-2">
                    <Label
                      htmlFor="max_retries"
                      className="text-sm md:text-base"
                    >
                      Max Retries
                    </Label>
                    <Input
                      id="max_retries"
                      type="number"
                      value={providerSettings.max_retries || 3}
                      onChange={(e) =>
                        handleProviderChange(
                          'max_retries',
                          parseInt(e.target.value)
                        )
                      }
                      min="1"
                      max="10"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label
                      htmlFor="retry_delay"
                      className="text-sm md:text-base"
                    >
                      Retry Delay (seconds)
                    </Label>
                    <Input
                      id="retry_delay"
                      type="number"
                      value={providerSettings.retry_delay_seconds || 30}
                      onChange={(e) =>
                        handleProviderChange(
                          'retry_delay_seconds',
                          parseInt(e.target.value)
                        )
                      }
                      min="5"
                      max="300"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label
                      htmlFor="rate_limit"
                      className="text-sm md:text-base"
                    >
                      Rate Limit (per minute)
                    </Label>
                    <Input
                      id="rate_limit"
                      type="number"
                      value={providerSettings.rate_limit_per_minute || 20}
                      onChange={(e) =>
                        handleProviderChange(
                          'rate_limit_per_minute',
                          parseInt(e.target.value)
                        )
                      }
                      min="1"
                      max="100"
                    />
                  </div>
                </div>

                <div className="flex justify-end">
                  <Button
                    size="sm"
                    onClick={handleSaveProvider}
                    disabled={updateProviderMutation.isPending}
                    className="w-full sm:w-auto"
                  >
                    {updateProviderMutation.isPending ? (
                      <Loader2 className="h-4 w-4 animate-spin mr-2" />
                    ) : (
                      <Save className="h-4 w-4 mr-2" />
                    )}
                    Save Bot Settings
                  </Button>
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        )}

        {/* Analytics Tab - Admin Only */}
        {canManageTelegramProvider(user) && (
          <TabsContent value="analytics" className="space-y-4 md:space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-xs sm:text-sm font-medium">
                    Total Messages
                  </CardTitle>
                  <MessageSquare className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                  <div className="text-xl md:text-2xl font-bold">
                    {analyticsData?.totalMessages || 0}
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-xs sm:text-sm font-medium">
                    Success Rate
                  </CardTitle>
                  <Send className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                  <div className="text-xl md:text-2xl font-bold">
                    {analyticsData?.successRate?.toFixed(1) || 0}%
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-xs sm:text-sm font-medium">
                    Messages Sent
                  </CardTitle>
                  <Send className="h-4 w-4 text-green-600" />
                </CardHeader>
                <CardContent>
                  <div className="text-xl md:text-2xl font-bold text-green-600">
                    {analyticsData?.statusCounts?.sent || 0}
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-xs sm:text-sm font-medium">
                    Messages Failed
                  </CardTitle>
                  <Send className="h-4 w-4 text-red-600" />
                </CardHeader>
                <CardContent>
                  <div className="text-xl md:text-2xl font-bold text-red-600">
                    {analyticsData?.statusCounts?.failed || 0}
                  </div>
                </CardContent>
              </Card>
            </div>

            <Card>
              <CardHeader>
                <CardTitle className="text-base md:text-lg">
                  Message Types
                </CardTitle>
                <CardDescription>
                  Breakdown of messages by notification type
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  {analyticsData?.typeCounts &&
                    Object.entries(analyticsData.typeCounts).map(
                      ([type, count]) => (
                        <div
                          key={type}
                          className="flex items-center justify-between"
                        >
                          <span className="text-sm capitalize">
                            {type.replace('_', ' ')}
                          </span>
                          <Badge variant="outline">{String(count)}</Badge>
                        </div>
                      )
                    )}
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        )}

        {/* Message Logs Tab - Admin Only */}
        {canViewNotificationLogs(user) && (
          <TabsContent value="logs" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2">
                  <List className="h-5 w-5" />
                  Telegram Message Logs
                </CardTitle>
                <CardDescription>
                  View Telegram message delivery history and status
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                {/* Filters */}
                <div className="flex flex-wrap gap-4 items-end">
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
                      <SelectTrigger className="w-32">
                        <SelectValue placeholder="All" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All</SelectItem>
                        <SelectItem value="sent">Sent</SelectItem>
                        <SelectItem value="delivered">Delivered</SelectItem>
                        <SelectItem value="failed">Failed</SelectItem>
                        <SelectItem value="pending">Pending</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="type-filter">Message Type</Label>
                    <Select
                      value={logsFilters.messageType}
                      onValueChange={(value) =>
                        setLogsFilters((prev) => ({
                          ...prev,
                          messageType: value,
                          offset: 0,
                        }))
                      }
                    >
                      <SelectTrigger className="w-40">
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
                        <SelectItem value="test">Test Message</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => refetchLogs()}
                    disabled={logsLoading}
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
                  <div className="border rounded-lg">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Time</TableHead>
                          <TableHead>User ID</TableHead>
                          <TableHead>Type</TableHead>
                          <TableHead>Status</TableHead>
                          <TableHead>Message Preview</TableHead>
                          <TableHead>Message ID</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {logsData.logs.map((log: any) => (
                          <TableRow key={log.id}>
                            <TableCell className="text-sm">
                              {new Date(log.created_at).toLocaleString()}
                            </TableCell>
                            <TableCell className="text-sm font-mono">
                              {log.telegram_user_id || log.telegram_chat_id}
                            </TableCell>
                            <TableCell>
                              <Badge variant="outline" className="text-xs">
                                {log.message_type}
                              </Badge>
                            </TableCell>
                            <TableCell>
                              <Badge
                                variant={
                                  log.status === 'sent' ||
                                  log.status === 'delivered'
                                    ? 'default'
                                    : log.status === 'failed'
                                      ? 'destructive'
                                      : 'secondary'
                                }
                                className="text-xs"
                              >
                                {log.status}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-sm max-w-xs truncate">
                              {log.message_text?.substring(0, 50)}...
                            </TableCell>
                            <TableCell className="font-mono text-xs max-w-xs truncate">
                              {log.message_id}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                ) : (
                  <div className="text-center p-8 text-muted-foreground">
                    <MessageSquare className="h-12 w-12 mx-auto mb-4 opacity-50" />
                    <p>No message logs found</p>
                    <p className="text-sm">
                      Telegram message logs will appear here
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

        {/* Notification Preferences Tab */}
        <TabsContent value="preferences" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">
                Telegram Notification Preferences
              </CardTitle>
              <CardDescription>
                Choose which types of bug notifications you want to receive via
                Telegram
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <Alert>
                <Filter className="h-4 w-4" />
                <AlertDescription>
                  These preferences control which bug-related notifications you
                  receive via Telegram. Enable/disable Telegram notifications
                  globally in the "My Settings" tab.
                </AlertDescription>
              </Alert>

              <div className="space-y-4">
                <h4 className="text-sm font-medium">Bug Notification Types</h4>

                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <Label htmlFor="bug-assigned">Bug Assigned to Me</Label>
                    <p className="text-sm text-muted-foreground">
                      When a bug is assigned to you
                    </p>
                  </div>
                  <Switch
                    id="bug-assigned"
                    checked={notificationSettings.bug_assigned}
                    onCheckedChange={(checked) =>
                      handleNotificationSettingChange('bug_assigned', checked)
                    }
                  />
                </div>

                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <Label htmlFor="bug-status-changed">
                      Bug Status Dev Changed
                    </Label>
                    <p className="text-sm text-muted-foreground">
                      When the status dev of a bug you're watching changes
                    </p>
                  </div>
                  <Switch
                    id="bug-status-changed"
                    checked={notificationSettings.bug_status_changed}
                    onCheckedChange={(checked) =>
                      handleNotificationSettingChange(
                        'bug_status_changed',
                        checked
                      )
                    }
                  />
                </div>

                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <Label htmlFor="bug-status-qa-changed">
                      Bug Status QA Changed
                    </Label>
                    <p className="text-sm text-muted-foreground">
                      When the status QA of a bug you're watching changes
                    </p>
                  </div>
                  <Switch
                    id="bug-status-qa-changed"
                    checked={notificationSettings.bug_status_qa_changed}
                    onCheckedChange={(checked) =>
                      handleNotificationSettingChange(
                        'bug_status_qa_changed',
                        checked
                      )
                    }
                  />
                </div>

                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <Label htmlFor="bug-commented">Bug Commented</Label>
                    <p className="text-sm text-muted-foreground">
                      When someone comments on a bug you're watching
                    </p>
                  </div>
                  <Switch
                    id="bug-commented"
                    checked={notificationSettings.bug_commented}
                    onCheckedChange={(checked) =>
                      handleNotificationSettingChange('bug_commented', checked)
                    }
                  />
                </div>

                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <Label htmlFor="bug-created">Bug Created</Label>
                    <p className="text-sm text-muted-foreground">
                      When a new bug is created in a project you're watching
                    </p>
                  </div>
                  <Switch
                    id="bug-created"
                    checked={notificationSettings.bug_created}
                    onCheckedChange={(checked) =>
                      handleNotificationSettingChange('bug_created', checked)
                    }
                  />
                </div>

                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <Label htmlFor="bug-updated">Bug Updated</Label>
                    <p className="text-sm text-muted-foreground">
                      When a bug you're watching is updated (excluding status
                      changes)
                    </p>
                  </div>
                  <Switch
                    id="bug-updated"
                    checked={notificationSettings.bug_updated}
                    onCheckedChange={(checked) =>
                      handleNotificationSettingChange('bug_updated', checked)
                    }
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <Button
                  size="sm"
                  onClick={handleSaveNotificationSettings}
                  disabled={updateNotificationSettingsMutation.isPending}
                >
                  {updateNotificationSettingsMutation.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin mr-2" />
                  ) : (
                    <Save className="h-4 w-4 mr-2" />
                  )}
                  Save Preferences
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

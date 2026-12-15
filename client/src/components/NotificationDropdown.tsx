import { useEffect, useRef, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Bell, Check, CheckCheck, Loader2 } from 'lucide-react';
import { formatDistanceFromNow } from '@/lib/date';
import { useLocation } from 'wouter';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { api } from '@/lib/api';

const getErrorMessage = (error: unknown): string | undefined => {
  if (!error) return undefined;
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  if (
    typeof error === 'object' &&
    error !== null &&
    'message' in error &&
    typeof (error as { message?: unknown }).message === 'string'
  ) {
    return (error as { message: string }).message;
  }
  return undefined;
};

interface Notification {
  id: string;
  userId: string;
  bugId: string | null;
  type:
    | 'bug_created'
    | 'bug_assigned'
    | 'bug_status_changed'
    | 'bug_commented'
    | 'bug_updated';
  title: string;
  message: string;
  isRead: number;
  createdAt: string;
}

interface NotificationResponse {
  success: boolean;
  data: Notification[];
}

interface UnreadCountResponse {
  success: boolean;
  data: { count: number };
}

export function NotificationDropdown() {
  const [open, setOpen] = useState(false);
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { isAuthenticated, checkAuth } = useAuth();
  const lastErrorMessageRef = useRef<string | undefined>();

  // Fetch notifications with polling
  const {
    data: notificationsData,
    isLoading,
    error: notificationsError,
  } = useQuery<NotificationResponse>({
    queryKey: ['notifications'],
    queryFn: async () => {
      const response = await api.getNotifications();
      if (!response.success || !response.data) {
        throw new Error(response.message || 'Failed to fetch notifications');
      }
      return { success: response.success, data: response.data };
    },
    refetchInterval: isAuthenticated ? 30000 : false,
    enabled: isAuthenticated,
    retry: 1,
  });

  // Fetch unread count (for badge)
  const { data: unreadCountData, error: unreadCountError } =
    useQuery<UnreadCountResponse>({
      queryKey: ['notifications', 'unread-count'],
      queryFn: async () => {
        const response = await api.getUnreadNotificationCount();
        if (!response.success || !response.data) {
          throw new Error(response.message || 'Failed to fetch unread count');
        }
        return { success: response.success, data: response.data };
      },
      refetchInterval: isAuthenticated ? 30000 : false,
      enabled: isAuthenticated,
      retry: 1,
    });

  useEffect(() => {
    const messages = [notificationsError, unreadCountError]
      .map((error) => getErrorMessage(error))
      .filter((message): message is string => Boolean(message));

    if (messages.length === 0) {
      if (lastErrorMessageRef.current) {
        lastErrorMessageRef.current = undefined;
      }
      return;
    }

    const message = messages[0];

    if (lastErrorMessageRef.current === message) {
      return;
    }

    lastErrorMessageRef.current = message;

    toast({
      title: 'Error',
      description: message,
      variant: 'destructive',
    });

    if (message.toLowerCase().includes('auth')) {
      void checkAuth({ silent: true });
    }
  }, [notificationsError, unreadCountError, toast, checkAuth]);

  // Mark single notification as read with optimistic update
  const markAsReadMutation = useMutation({
    mutationFn: async (notificationId: string) => {
      const response = await api.markNotificationAsRead(notificationId);
      if (!response.success) {
        throw new Error(
          response.message || 'Failed to mark notification as read'
        );
      }
      return response;
    },
    onMutate: async (notificationId) => {
      // Cancel outgoing refetches
      await queryClient.cancelQueries({ queryKey: ['notifications'] });
      await queryClient.cancelQueries({
        queryKey: ['notifications', 'unread-count'],
      });

      // Snapshot previous values
      const previousNotifications = queryClient.getQueryData(['notifications']);
      const previousCount = queryClient.getQueryData([
        'notifications',
        'unread-count',
      ]);

      // Optimistically update notifications
      queryClient.setQueryData(['notifications'], (old: any) => {
        if (!old?.data) return old;
        return {
          ...old,
          data: old.data.map((n: Notification) =>
            n.id === notificationId ? { ...n, isRead: 1 } : n
          ),
        };
      });

      // Optimistically update count
      queryClient.setQueryData(
        ['notifications', 'unread-count'],
        (old: any) => {
          if (!old?.data?.count) return old;
          return {
            ...old,
            data: { count: Math.max(0, old.data.count - 1) },
          };
        }
      );

      return { previousNotifications, previousCount };
    },
    onError: (_err, _notificationId, context) => {
      // Rollback on error
      if (context?.previousNotifications) {
        queryClient.setQueryData(
          ['notifications'],
          context.previousNotifications
        );
      }
      if (context?.previousCount) {
        queryClient.setQueryData(
          ['notifications', 'unread-count'],
          context.previousCount
        );
      }
    },
    onSettled: () => {
      // Refetch to ensure consistency
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({
        queryKey: ['notifications', 'unread-count'],
      });
    },
  });

  // Mark all notifications as read
  const markAllAsReadMutation = useMutation({
    mutationFn: async () => {
      const response = await api.markAllNotificationsAsRead();
      if (!response.success) {
        throw new Error(
          response.message || 'Failed to mark all notifications as read'
        );
      }
      return response;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({
        queryKey: ['notifications', 'unread-count'],
      });
      toast({
        title: 'Success',
        description: 'All notifications marked as read',
      });
    },
    onError: () => {
      toast({
        title: 'Error',
        description: 'Failed to mark all notifications as read',
        variant: 'destructive',
      });
    },
  });

  const notifications: Notification[] = notificationsData?.data || [];
  const unreadCount = unreadCountData?.data?.count || 0;

  const handleNotificationClick = async (notification: Notification) => {
    // Optimistically mark as read immediately (no wait needed)
    if (notification.isRead === 0) {
      markAsReadMutation.mutate(notification.id);
    }

    // Navigate immediately for better UX
    if (notification.bugId) {
      navigate(`/bugs/${notification.bugId}`);
      setOpen(false);
    }
  };

  const handleMarkAllAsRead = () => {
    markAllAsReadMutation.mutate();
  };

  const getNotificationIcon = (_type: Notification['type']) => {
    // Could add different icons per type in the future
    return <Bell className="h-4 w-4" />;
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative min-h-[48px] min-w-[48px]"
        >
          <Bell className="h-5 w-5" />
          {unreadCount > 0 && (
            <Badge
              variant="destructive"
              className="absolute -top-0.5 -right-0.5 h-5 w-5 flex items-center justify-center p-0 text-xs font-medium"
            >
              {unreadCount > 99 ? '99+' : unreadCount}
            </Badge>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-96 p-0" align="end">
        <div className="flex items-center justify-between p-4 border-b">
          <h3 className="font-semibold">Notifications</h3>
          {unreadCount > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={handleMarkAllAsRead}
              disabled={markAllAsReadMutation.isPending}
            >
              {markAllAsReadMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <>
                  <CheckCheck className="h-4 w-4 mr-1" />
                  Mark all read
                </>
              )}
            </Button>
          )}
        </div>

        <ScrollArea className="h-[400px]">
          {isLoading ? (
            <div className="flex items-center justify-center p-8">
              <Loader2 className="h-6 w-6 animate-spin" />
            </div>
          ) : notifications.length === 0 ? (
            <div className="flex flex-col items-center justify-center p-8 text-center">
              <Bell className="h-12 w-12 text-muted-foreground mb-2" />
              <p className="text-sm text-muted-foreground">No notifications</p>
              <p className="text-xs text-muted-foreground mt-1">
                You're all caught up!
              </p>
            </div>
          ) : (
            <div className="divide-y">
              {notifications.map((notification) => (
                <div
                  key={notification.id}
                  className={`p-4 hover:bg-accent cursor-pointer transition-colors ${
                    notification.isRead === 0 ? 'bg-muted/50' : ''
                  }`}
                  onClick={() => handleNotificationClick(notification)}
                >
                  <div className="flex items-start gap-3">
                    <div
                      className={`mt-1 ${
                        notification.isRead === 0
                          ? 'text-primary'
                          : 'text-muted-foreground'
                      }`}
                    >
                      {getNotificationIcon(notification.type)}
                    </div>
                    <div className="flex-1 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <p
                          className={`text-sm font-medium ${
                            notification.isRead === 0 ? 'font-semibold' : ''
                          }`}
                        >
                          {notification.title}
                        </p>
                        {notification.isRead === 0 && (
                          <div className="h-2 w-2 rounded-full bg-primary flex-shrink-0 mt-1" />
                        )}
                      </div>
                      <p className="text-sm text-muted-foreground">
                        {notification.message}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {formatDistanceFromNow(notification.createdAt)}
                      </p>
                    </div>
                    {notification.isRead === 0 && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-8 px-2"
                        onClick={(e) => {
                          e.stopPropagation();
                          markAsReadMutation.mutate(notification.id);
                        }}
                      >
                        <Check className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </ScrollArea>

        {notifications.length > 0 && (
          <>
            <Separator />
            <div className="p-2">
              <Button
                variant="ghost"
                className="w-full text-sm"
                onClick={() => {
                  setOpen(false);
                  // Navigate to settings page with notifications tab
                  navigate('/settings?tab=notifications');
                }}
              >
                View all notifications
              </Button>
            </div>
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}

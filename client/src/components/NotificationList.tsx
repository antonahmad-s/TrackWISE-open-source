import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Bell, Check, CheckCheck, Loader2 } from 'lucide-react';
import { formatDistanceFromNow } from '@/lib/date';
import { useLocation } from 'wouter';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { api } from '@/lib/api';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Label } from '@/components/ui/label';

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
  total: number;
  page: number;
  limit: number;
}

interface UnreadCountResponse {
  success: boolean;
  data: { count: number };
}

export function NotificationList() {
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [filter, setFilter] = useState<'all' | 'unread' | 'read'>('all');
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { isAuthenticated } = useAuth();

  // Fetch notifications with pagination and filters
  const {
    data: notificationsData,
    isLoading,
    error: notificationsError,
  } = useQuery<NotificationResponse>({
    queryKey: ['notifications', 'list', page, limit, filter],
    queryFn: async () => {
      // For now, we'll use the existing endpoint but could extend it later
      const response = await api.getNotifications();
      if (!response.success || !response.data) {
        throw new Error(response.message || 'Failed to fetch notifications');
      }

      let filteredData = response.data;

      // Apply client-side filtering
      if (filter === 'unread') {
        filteredData = filteredData.filter((n) => n.isRead === 0);
      } else if (filter === 'read') {
        filteredData = filteredData.filter((n) => n.isRead === 1);
      }

      // Apply pagination
      const startIndex = (page - 1) * limit;
      const endIndex = startIndex + limit;
      const paginatedData = filteredData.slice(startIndex, endIndex);

      return {
        success: response.success,
        data: paginatedData,
        total: filteredData.length,
        page,
        limit,
      };
    },
    enabled: isAuthenticated,
    retry: 1,
  });

  // Fetch unread count
  const { data: unreadCountData } = useQuery<UnreadCountResponse>({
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
    if (notificationsError) {
      toast({
        title: 'Error',
        description: 'Failed to load notifications',
        variant: 'destructive',
      });
    }
  }, [notificationsError, toast]);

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
      toast({
        title: 'Error',
        description: 'Failed to mark notification as read',
        variant: 'destructive',
      });
    },
    onSuccess: () => {
      toast({
        title: 'Success',
        description: 'Notification marked as read',
      });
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

  const notifications = notificationsData?.data || [];
  const total = notificationsData?.total || 0;
  const unreadCount = unreadCountData?.data?.count || 0;
  const totalPages = Math.ceil(total / limit);

  const handleNotificationClick = (notification: Notification) => {
    // Optimistically mark as read immediately (no wait needed)
    if (notification.isRead === 0) {
      markAsReadMutation.mutate(notification.id);
    }

    // Navigate immediately for better UX
    if (notification.bugId) {
      navigate(`/bugs/${notification.bugId}`);
    }
  };

  const handleMarkAllAsRead = () => {
    markAllAsReadMutation.mutate();
  };

  const getNotificationIcon = (_type: Notification['type']) => {
    return <Bell className="h-4 w-4" />;
  };

  const getNotificationTypeColor = (type: Notification['type']) => {
    switch (type) {
      case 'bug_created':
        return 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-300';
      case 'bug_assigned':
        return 'bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-300';
      case 'bug_status_changed':
        return 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300';
      case 'bug_commented':
        return 'bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-300';
      case 'bug_updated':
        return 'bg-gray-100 text-gray-800 dark:bg-gray-900 dark:text-gray-300';
      default:
        return 'bg-gray-100 text-gray-800 dark:bg-gray-900 dark:text-gray-300';
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold">Notifications</h2>
          <p className="text-muted-foreground">
            View and manage all your notifications
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="secondary" className="px-3 py-1">
            {unreadCount} unread
          </Badge>
          {unreadCount > 0 && (
            <Button
              variant="outline"
              size="sm"
              onClick={handleMarkAllAsRead}
              disabled={markAllAsReadMutation.isPending}
            >
              {markAllAsReadMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
              ) : (
                <CheckCheck className="h-4 w-4 mr-2" />
              )}
              Mark all read
            </Button>
          )}
        </div>
      </div>

      {/* Filters */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Filters</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-2">
              <Label htmlFor="filter">Status</Label>
              <Select
                value={filter}
                onValueChange={(value: any) => setFilter(value)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Filter notifications" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All notifications</SelectItem>
                  <SelectItem value="unread">Unread only</SelectItem>
                  <SelectItem value="read">Read only</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="limit">Items per page</Label>
              <Select
                value={limit.toString()}
                onValueChange={(value) => setLimit(parseInt(value))}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="10">10</SelectItem>
                  <SelectItem value="20">20</SelectItem>
                  <SelectItem value="50">50</SelectItem>
                  <SelectItem value="100">100</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Showing</Label>
              <div className="text-sm text-muted-foreground py-2">
                {total > 0 ? (
                  <>
                    {(page - 1) * limit + 1}-{Math.min(page * limit, total)} of{' '}
                    {total} notifications
                  </>
                ) : (
                  'No notifications'
                )}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Notifications List */}
      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="flex items-center justify-center p-8">
              <Loader2 className="h-6 w-6 animate-spin" />
            </div>
          ) : notifications.length === 0 ? (
            <div className="flex flex-col items-center justify-center p-8 text-center">
              <Bell className="h-12 w-12 text-muted-foreground mb-2" />
              <p className="text-sm text-muted-foreground">
                No notifications found
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                {filter === 'unread'
                  ? 'You have no unread notifications.'
                  : filter === 'read'
                  ? 'You have no read notifications.'
                  : 'You have no notifications yet.'}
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
                  <div className="flex items-start gap-4">
                    <div
                      className={`mt-1 ${
                        notification.isRead === 0
                          ? 'text-primary'
                          : 'text-muted-foreground'
                      }`}
                    >
                      {getNotificationIcon(notification.type)}
                    </div>
                    <div className="flex-1 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <p
                            className={`text-sm font-medium ${
                              notification.isRead === 0 ? 'font-semibold' : ''
                            }`}
                          >
                            {notification.title}
                          </p>
                          <Badge
                            variant="secondary"
                            className={`text-xs ${getNotificationTypeColor(
                              notification.type
                            )}`}
                          >
                            {notification.type
                              .replace('bug_', '')
                              .replace('_', ' ')}
                          </Badge>
                        </div>
                        {notification.isRead === 0 && (
                          <div className="h-2 w-2 rounded-full bg-primary flex-shrink-0 mt-1" />
                        )}
                      </div>
                      <p className="text-sm text-muted-foreground">
                        {notification.message}
                      </p>
                      <div className="flex items-center justify-between">
                        <p className="text-xs text-muted-foreground">
                          {formatDistanceFromNow(notification.createdAt)}
                        </p>
                        {notification.isRead === 0 && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 px-2"
                            onClick={(e) => {
                              e.stopPropagation();
                              markAsReadMutation.mutate(notification.id);
                            }}
                            disabled={markAsReadMutation.isPending}
                          >
                            {markAsReadMutation.isPending ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Check className="h-4 w-4" />
                            )}
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between">
          <div className="text-sm text-muted-foreground">
            Page {page} of {totalPages}
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPage(page - 1)}
              disabled={page === 1}
            >
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPage(page + 1)}
              disabled={page === totalPages}
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

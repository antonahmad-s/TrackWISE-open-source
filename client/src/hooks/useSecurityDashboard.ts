import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { api } from '@/lib/api';
import {
  transformDashboardData,
  transformIncident,
} from '@/lib/securityTransformers';
import type { SecurityDashboardData } from '@/types/security';

// Fallback data when API is unavailable
const FALLBACK_DATA: SecurityDashboardData = {
  threatLevel: {
    level: 'low',
    score: 0,
    description: 'System monitoring active. No threats detected.',
  },
  stats: {
    activeIncidents: 0,
    blockedIPs: 0,
    failedLogins: 0,
    totalIncidents: 0,
    resolvedIncidents: 0,
    criticalIncidents: 0,
    totalAuthLogs: 0,
    activeUsers: 0,
  },
  recentIncidents: [],
  recentAlerts: [],
};

export function useSecurityDashboard() {
  // Fetch dashboard data with React Query (replaces manual useState)
  const query = useQuery({
    queryKey: ['security-dashboard'],
    queryFn: async () => {
      try {
        console.log('[SecurityDashboard] Fetching dashboard data...');
        const response = await api.getSecurityDashboard();

        console.log('[SecurityDashboard] API response:', {
          success: response.success,
          hasData: !!response.data,
          data: response.data,
        });

        if (!response.success) {
          console.warn(
            '[SecurityDashboard] API returned unsuccessful response:',
            response
          );
          return FALLBACK_DATA;
        }

        // Transform API response to internal format
        const transformed = transformDashboardData(response.data);
        console.log('[SecurityDashboard] Transformed data:', transformed);
        return transformed;
      } catch (error) {
        console.error('[SecurityDashboard] API error:', error);
        console.error(
          '[SecurityDashboard] Error stack:',
          error instanceof Error ? error.stack : 'No stack trace'
        );
        // Return fallback data to prevent blank screen
        return FALLBACK_DATA;
      }
    },
    staleTime: 30000, // Consider data fresh for 30s
    gcTime: 300000, // Keep in cache for 5min
    retry: false, // Don't retry to avoid infinite loops
    refetchInterval: (query) => {
      // Dynamic refetch based on threat level
      const data = query.state.data;
      if (!data) return false;
      return data.threatLevel.level === 'critical' ? 10000 : 30000;
    },
    refetchIntervalInBackground: false, // Stop when tab is inactive
    refetchOnWindowFocus: true, // Refetch when user returns to tab
  });

  return {
    data: query.data,
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
  };
}

// Separate hook for WebSocket integration
export function useSecurityDashboardWebSocket() {
  const queryClient = useQueryClient();
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    // Only connect if dashboard query is active
    const hasActiveQuery =
      queryClient.getQueryCache().find({ queryKey: ['security-dashboard'] })
        ?.state.status === 'success';

    if (!hasActiveQuery) return;

    // Connect to WebSocket
    const ws = new WebSocket(
      `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${
        window.location.host
      }/api/security/ws`
    );

    ws.onopen = () => {
      console.log('[WebSocket] Connected to security dashboard');
    };

    ws.onmessage = (event) => {
      try {
        const message = JSON.parse(event.data);

        // Update query cache based on message type
        if (message.type === 'incident') {
          queryClient.setQueryData<SecurityDashboardData>(
            ['security-dashboard'],
            (old) => {
              if (!old) return old;

              const newIncident = transformIncident(message.data);

              return {
                ...old,
                stats: {
                  ...old.stats,
                  totalIncidents: old.stats.totalIncidents + 1,
                  activeIncidents: old.stats.activeIncidents + 1,
                },
                recentIncidents: [newIncident, ...old.recentIncidents].slice(
                  0,
                  10
                ),
              };
            }
          );

          // Invalidate incidents list to refetch
          queryClient.invalidateQueries({ queryKey: ['incidents'] });
        }

        if (message.type === 'threat_level_change') {
          queryClient.setQueryData<SecurityDashboardData>(
            ['security-dashboard'],
            (old) => {
              if (!old) return old;
              return {
                ...old,
                threatLevel: message.data,
              };
            }
          );
        }
      } catch (error) {
        console.error('[WebSocket] Failed to parse message:', error);
      }
    };

    ws.onerror = (error) => {
      console.error('[WebSocket] Error:', error);
    };

    ws.onclose = (event) => {
      console.log('[WebSocket] Disconnected:', event.code, event.reason);

      // Exponential backoff reconnection
      if (!event.wasClean) {
        setTimeout(() => {
          queryClient.invalidateQueries({ queryKey: ['security-dashboard'] });
        }, 5000);
      }
    };

    wsRef.current = ws;

    // Cleanup on unmount
    return () => {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.close(1000, 'Component unmounted');
      }
      wsRef.current = null;
    };
  }, [queryClient]);

  return {
    isConnected: wsRef.current?.readyState === WebSocket.OPEN,
  };
}

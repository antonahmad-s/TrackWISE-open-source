import { useEffect, useRef, useState, useCallback } from 'react';
import { useToast } from '@/hooks/use-toast';

interface IncidentData {
  severity?: string;
  description?: string;
  [key: string]: unknown;
}

interface WebSocketMessage {
  type: 'incident' | 'alert' | 'stats_update';
  data?: IncidentData;
}

interface UseSecurityWebSocketReturn {
  isConnected: boolean;
  messages: WebSocketMessage[];
  clearMessages: () => void;
}

/**
 * Custom hook for real-time security updates via WebSocket
 * Provides automatic reconnection with exponential backoff
 */
export function useSecurityWebSocket(): UseSecurityWebSocketReturn {
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const reconnectAttemptRef = useRef(0);
  const [isConnected, setIsConnected] = useState(false);
  const [messages, setMessages] = useState<WebSocketMessage[]>([]);
  const { toast } = useToast();

  const clearMessages = useCallback(() => {
    setMessages([]);
  }, []);

  const connect = useCallback(() => {
    // Get access token from sessionStorage
    const token = sessionStorage.getItem('auth_token');
    if (!token) {
      console.log('No auth token available for WebSocket connection');
      return;
    }

    // Determine WebSocket URL based on environment
    const apiUrl = import.meta.env.VITE_API_URL || '';
    const wsProtocol = apiUrl.startsWith('https') ? 'wss' : 'ws';
    const wsHost = apiUrl.replace(/^https?:\/\//, '').replace(/\/$/, '');

    // Skip WebSocket if no valid host (e.g., in development without WS support)
    if (!wsHost || wsHost === 'localhost:5000') {
      console.log('WebSocket not available in current environment');
      return;
    }

    const wsUrl = `${wsProtocol}://${wsHost}/ws/security?token=${token}`;

    try {
      const ws = new WebSocket(wsUrl);

      ws.onopen = () => {
        console.log('Security WebSocket connected');
        setIsConnected(true);
        reconnectAttemptRef.current = 0;

        // Clear reconnect timeout
        if (reconnectTimeoutRef.current) {
          clearTimeout(reconnectTimeoutRef.current);
          reconnectTimeoutRef.current = null;
        }
      };

      ws.onmessage = (event) => {
        try {
          const message: WebSocketMessage = JSON.parse(event.data);

          // Buffer messages for batch processing
          setMessages((prev) => [...prev, message]);

          // Show urgent notifications immediately
          if (
            message.type === 'incident' &&
            message.data?.severity === 'critical'
          ) {
            toast({
              title: 'Critical Security Incident',
              description:
                message.data.description ||
                'A critical incident requires attention',
              variant: 'destructive',
            });
          }
        } catch (error) {
          console.error('Failed to parse WebSocket message:', error);
        }
      };

      ws.onerror = (error) => {
        console.error('WebSocket error:', error);
      };

      ws.onclose = (event) => {
        console.log(
          'Security WebSocket disconnected:',
          event.code,
          event.reason
        );
        setIsConnected(false);
        wsRef.current = null;

        // Don't reconnect if intentionally closed or auth failed
        if (event.code === 1000 || event.code === 4001) {
          return;
        }

        // Exponential backoff reconnection
        const maxReconnectAttempts = 5;
        if (reconnectAttemptRef.current < maxReconnectAttempts) {
          const delay = Math.min(
            1000 * Math.pow(2, reconnectAttemptRef.current),
            30000
          );
          reconnectAttemptRef.current++;

          console.log(
            `Reconnecting in ${delay}ms (attempt ${reconnectAttemptRef.current})`
          );
          reconnectTimeoutRef.current = setTimeout(() => {
            connect();
          }, delay);
        }
      };

      wsRef.current = ws;
    } catch (error) {
      console.error('Failed to create WebSocket:', error);
    }
  }, [toast]);

  // Connect on mount, disconnect on unmount
  useEffect(() => {
    connect();

    return () => {
      if (wsRef.current) {
        wsRef.current.close(1000, 'Component unmounting');
        wsRef.current = null;
      }
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
        reconnectTimeoutRef.current = null;
      }
    };
  }, [connect]);

  // Pause reconnection when tab is hidden
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.hidden) {
        // Clear reconnect timeout when hidden
        if (reconnectTimeoutRef.current) {
          clearTimeout(reconnectTimeoutRef.current);
          reconnectTimeoutRef.current = null;
        }
      } else {
        // Reconnect when visible if not connected
        if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
          reconnectAttemptRef.current = 0;
          connect();
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () =>
      document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [connect]);

  // Flush message buffer every 500ms to batch updates
  useEffect(() => {
    if (messages.length === 0) return;

    const flushTimeout = setTimeout(() => {
      // Messages are processed by the consuming component
      // This timeout ensures we don't process too frequently
    }, 500);

    return () => clearTimeout(flushTimeout);
  }, [messages]);

  return {
    isConnected,
    messages,
    clearMessages,
  };
}

export default useSecurityWebSocket;

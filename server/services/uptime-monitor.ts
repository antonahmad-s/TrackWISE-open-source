/**
 * API Uptime Monitoring Service
 * Monitors API endpoints health and availability
 */

import { Hono } from 'hono';
import { cors } from 'hono/cors';

interface EndpointStatus {
  url: string;
  status: 'up' | 'down' | 'degraded';
  responseTime: number;
  lastChecked: Date;
  uptime: number; // percentage
  totalChecks: number;
  successfulChecks: number;
  error?: string;
}

class UptimeMonitor {
  private endpoints: Map<string, EndpointStatus> = new Map();
  private checkInterval: NodeJS.Timeout | null = null;
  private readonly CHECK_INTERVAL = 60000; // 1 minute
  private readonly HISTORY_SIZE = 100; // Keep last 100 checks per endpoint

  constructor() {
    // Don't start monitoring automatically in Cloudflare Workers
    // Monitoring will be started manually when needed
  }

  /**
   * Add an endpoint to monitor
   */
  addEndpoint(url: string, name?: string): void {
    const endpointKey = name || url;
    if (!this.endpoints.has(endpointKey)) {
      this.endpoints.set(endpointKey, {
        url,
        status: 'unknown' as any,
        responseTime: 0,
        lastChecked: new Date(),
        uptime: 100,
        totalChecks: 0,
        successfulChecks: 0,
      });
    }
  }

  /**
   * Remove an endpoint from monitoring
   */
  removeEndpoint(name: string): void {
    this.endpoints.delete(name);
  }

  /**
   * Check a single endpoint
   */
  private async checkEndpoint(endpointKey: string): Promise<void> {
    const endpoint = this.endpoints.get(endpointKey);
    if (!endpoint) return;

    const startTime = Date.now();

    try {
      const response = await fetch(endpoint.url, {
        method: 'GET',
        headers: {
          'User-Agent': 'TrackWise-Uptime-Monitor/1.0',
        },
        signal: AbortSignal.timeout(10000), // 10 second timeout
      });

      const responseTime = Date.now() - startTime;
      endpoint.responseTime = responseTime;
      endpoint.lastChecked = new Date();
      endpoint.totalChecks++;

      if (response.ok) {
        endpoint.successfulChecks++;
        endpoint.status = responseTime > 3000 ? 'degraded' : 'up'; // >3s is degraded
        endpoint.error = undefined;
      } else {
        endpoint.status = 'down';
        endpoint.error = `HTTP ${response.status}: ${response.statusText}`;
      }
    } catch (error: any) {
      const responseTime = Date.now() - startTime;
      endpoint.responseTime = responseTime;
      endpoint.lastChecked = new Date();
      endpoint.totalChecks++;
      endpoint.status = 'down';
      endpoint.error = error.message || 'Network error';
    }

    // Calculate uptime percentage
    endpoint.uptime =
      endpoint.totalChecks > 0
        ? (endpoint.successfulChecks / endpoint.totalChecks) * 100
        : 100;
  }

  /**
   * Check all endpoints
   */
  private async checkAllEndpoints(): Promise<void> {
    const promises = Array.from(this.endpoints.keys()).map((key) =>
      this.checkEndpoint(key)
    );

    await Promise.allSettled(promises);
  }

  /**
   * Start monitoring
   */
  startMonitoring(): void {
    if (this.checkInterval) {
      clearInterval(this.checkInterval);
    }

    // Initial check
    this.checkAllEndpoints();

    // Set up periodic checks
    this.checkInterval = setInterval(() => {
      this.checkAllEndpoints();
    }, this.CHECK_INTERVAL);
  }

  /**
   * Stop monitoring
   */
  stopMonitoring(): void {
    if (this.checkInterval) {
      clearInterval(this.checkInterval);
      this.checkInterval = null;
    }
  }

  /**
   * Get status of all endpoints
   */
  getStatus(): Record<string, EndpointStatus> {
    return Object.fromEntries(this.endpoints);
  }

  /**
   * Get overall system health
   */
  getSystemHealth(): {
    overall: 'healthy' | 'degraded' | 'unhealthy';
    totalEndpoints: number;
    upEndpoints: number;
    downEndpoints: number;
    degradedEndpoints: number;
    averageUptime: number;
  } {
    const statuses = Array.from(this.endpoints.values());
    const totalEndpoints = statuses.length;
    const upEndpoints = statuses.filter((s) => s.status === 'up').length;
    const downEndpoints = statuses.filter((s) => s.status === 'down').length;
    const degradedEndpoints = statuses.filter(
      (s) => s.status === 'degraded'
    ).length;
    const averageUptime =
      statuses.length > 0
        ? statuses.reduce((sum, s) => sum + s.uptime, 0) / statuses.length
        : 100;

    let overall: 'healthy' | 'degraded' | 'unhealthy' = 'healthy';
    if (downEndpoints > 0) {
      overall = 'unhealthy';
    } else if (degradedEndpoints > 0 || averageUptime < 99) {
      overall = 'degraded';
    }

    return {
      overall,
      totalEndpoints,
      upEndpoints,
      downEndpoints,
      degradedEndpoints,
      averageUptime,
    };
  }
}

// Global monitor instance
const uptimeMonitor = new UptimeMonitor();

// Add default endpoints to monitor (only in non-Cloudflare environments)
// if (typeof globalThis !== 'undefined' && !globalThis.caches) {
//   uptimeMonitor.addEndpoint(
//     'https://your-api.your-subdomain.workers.dev/api/auth/check',
//     'auth-check'
//   );
//   uptimeMonitor.addEndpoint(
//     'https://your-api.your-subdomain.workers.dev/api/users',
//     'users-api'
//   );
//   uptimeMonitor.addEndpoint(
//     'https://your-api.your-subdomain.workers.dev/api/bugs',
//     'bugs-api'
//   );
//   uptimeMonitor.addEndpoint(
//     'https://your-api.your-subdomain.workers.dev/api/parameters',
//     'parameters-api'
//   );
// }

// Create monitoring API routes
const monitorApp = new Hono();

// CORS for monitoring endpoints
monitorApp.use(
  '*',
  cors({
    origin: [
      'http://localhost:5173',
      'http://localhost:5173',
    ],
    credentials: true,
  })
);

// Get system health
monitorApp.get('/health', async (c) => {
  const health = uptimeMonitor.getSystemHealth();
  const status =
    health.overall === 'healthy'
      ? 200
      : health.overall === 'degraded'
      ? 200
      : 503;

  return c.json(
    {
      status: health.overall,
      timestamp: new Date().toISOString(),
      ...health,
    },
    status
  );
});

// Get detailed endpoint status
monitorApp.get('/status', async (c) => {
  const status = uptimeMonitor.getStatus();

  return c.json({
    timestamp: new Date().toISOString(),
    endpoints: status,
  });
});

// Manual health check for specific endpoint
monitorApp.get('/check/:endpoint', async (c) => {
  const endpointName = c.req.param('endpoint');

  if (!endpointName) {
    return c.json({ error: 'Endpoint name required' }, 400);
  }

  // This would need to be implemented to check specific endpoints
  return c.json({ message: 'Manual check not implemented yet' }, 501);
});

export { uptimeMonitor, monitorApp };
export type { EndpointStatus };

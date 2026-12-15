/* eslint-disable no-undef */
/* eslint-disable @typescript-eslint/no-explicit-any */
// server/worker-refactored.ts - Cloudflare Workers with Hono
// NOTE: Routes are inline (not imported) because route files use PostgreSQL/Redis
// which are not available in Cloudflare Workers. We use Supabase instead.
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { createClient } from '@supabase/supabase-js';
import { SignJWT, jwtVerify } from 'jose';
import bcrypt from 'bcryptjs';
import type { R2Bucket, KVNamespace } from '@cloudflare/workers-types';
import { logger } from './services/logging';

// Cloudflare Workers Environment Type
type Env = {
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  JWT_SECRET: string;
  SESSION_MAX_AGE_DAYS?: string;
  UPLOADS_BUCKET: R2Bucket;
  RATE_LIMIT?: KVNamespace;
  METRICS_KV?: KVNamespace;
  VERSION?: string;
  SHEET_SYNC_TOKEN?: string;
  SHEET_SYNC_REPORTER_ID?: string;
  SHEET_SYNC_REPORTER_EMAIL?: string;
  SHEET_SYNC_REPORTER_USERNAME?: string;
  SHEET_SYNC_USER_ID?: string;
};

// Initialize Hono app with Cloudflare Workers bindings
const app = new Hono<{ Bindings: Env; Variables: { user: any } }>();

// ============================================
// GLOBAL MIDDLEWARE
// ============================================

// CORS Configuration
app.use(
  '*',
  cors({
    origin: (origin) => {
      if (!origin) return '*';

      const allowedOrigins = [
        'http://localhost:5173',
        'http://localhost:5000',
        'http://localhost:5001',
        'http://localhost:5002',
      ];

      if (allowedOrigins.includes(origin)) return origin;

      return null;
    },
    credentials: true,
    allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowHeaders: [
      'Content-Type',
      'Authorization',
      'X-Requested-With',
      'X-CSRF-Token',
    ],
    exposeHeaders: ['X-Total-Count', 'X-Rate-Limit-Remaining'],
  })
);

// Security Headers
app.use('*', async (c, next) => {
  c.header('X-Frame-Options', 'DENY');
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('X-XSS-Protection', '1; mode=block');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  c.header('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');

  if (c.req.url.startsWith('https://')) {
    c.header(
      'Strict-Transport-Security',
      'max-age=31536000; includeSubDomains'
    );
  }

  await next();
});

// ============================================
// HEALTH CHECK
// ============================================

app.get('/health', (c) =>
  c.json({
// ============================================
// HEALTH CHECK ENDPOINTS
// ============================================

app.get('/health', (c) =>
  c.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    service: 'trackwise-backend-workers-refactored',
    version: c.env?.VERSION || '2.0.0',
    platform: 'cloudflare-workers',
  })
);

app.get('/api/health', (c) =>
  c.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    service: 'trackwise-backend-workers-refactored',
    version: c.env?.VERSION || '2.0.0',
    platform: 'cloudflare-workers',
  })
);

// ============================================
// API ROUTES - Delegate to original worker.ts
// ============================================
// NOTE: For production use, import and mount routes from worker.ts
// This refactored version is a simplified entry point that delegates
// to the full implementation in worker.ts

// All API routes handled by original worker.ts implementation
// To use this refactored version, you need to:
// 1. Extract route handlers from worker.ts to separate modules
// 2. Ensure those modules use Supabase (not PostgreSQL pool)
// 3. Import and mount them here

// For now, this serves as the health check endpoint only
// Full API implementation is still in worker.ts

// ============================================
// CLOUDFLARE WORKERS EXPORT
// ============================================

export default {
  fetch: app.fetch,

  // Scheduled handler for cron jobs (if needed)
  async scheduled(event: any, env: Env, ctx: any) {
    console.log('Scheduled event triggered:', {
      cron: event.cron,
      scheduledTime: new Date(event.scheduledTime).toISOString(),
    });
    // Add scheduled tasks here (e.g., cleanup, backups, etc.)
  },
};

// Export types for use in other files
export type { Env };

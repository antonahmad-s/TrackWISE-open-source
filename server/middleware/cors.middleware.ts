// server/middleware/cors.middleware.ts - CORS configuration
import { cors } from 'hono/cors';

/**
 * CORS middleware with allowed origins
 */
export const corsMiddleware = cors({
  origin: (origin) => {
    // Allow requests with no origin (mobile apps, curl, server-to-server)
    if (!origin) return '*';

    // Set ALLOWED_ORIGINS (comma-separated) to your frontend origins.
    const configured = String(process.env.ALLOWED_ORIGINS ?? '')
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean);

    const allowedOrigins = [
      'http://localhost:5173',
      'http://localhost:5000',
      ...configured,
    ];

    // MUST return the origin string, or undefined to reject.
    return allowedOrigins.includes(origin) ? origin : undefined;
  },
  credentials: true,
  allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowHeaders: [
    'Content-Type',
    'Authorization',
    'X-Requested-With',
    'x-csrf-token',
    'X-CSRF-Token',
  ],
  exposeHeaders: ['X-Total-Count', 'X-Rate-Limit-Remaining'],
});

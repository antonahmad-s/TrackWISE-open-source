// server/middleware/guards.workers.ts - Auth guards for Cloudflare Workers
// Uses Supabase instead of PostgreSQL direct connection
import { getCookie, deleteCookie } from 'hono/cookie';
import { createClient } from '@supabase/supabase-js';
import { logger } from '../services/logging';

type WorkersEnv = {
  SUPABASE_URL: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  JWT_SECRET: string;
};

/**
 * Cloudflare Workers authentication guard
 * Uses Supabase for session validation instead of direct PostgreSQL
 */
export const workersAuthGuard = async (c: any, next: any) => {
  try {
    // Get token from cookie or Authorization header
    const authHeader = c.req.header('Authorization');
    let token = authHeader?.startsWith('Bearer ')
      ? authHeader.substring(7)
      : getCookie(c, 'tw_token');

    if (!token) {
      logger.warn('No token provided in auth guard');
      return c.json(
        {
          success: false,
          message: 'Authentication required',
        },
        401
      );
    }

    // Verify JWT token
    const { jwtVerify } = await import('jose');
    const secret = new TextEncoder().encode(c.env.JWT_SECRET);

    let payload: any;
    try {
      const verified = await jwtVerify(token, secret);
      payload = verified.payload;
    } catch {
      logger.warn('Invalid token in auth guard');
      deleteCookie(c, 'tw_token', { path: '/' });
      return c.json(
        {
          success: false,
          message: 'Invalid or expired token',
        },
        401
      );
    }

    // Extract session ID from JWT
    const sessionId = payload.sid;

    if (!sessionId) {
      logger.warn('No session ID in token');
      return c.json(
        {
          success: false,
          message: 'Invalid token format',
        },
        401
      );
    }

    // Initialize Supabase client with service role key
    const supabase = createClient(
      c.env.SUPABASE_URL,
      c.env.SUPABASE_SERVICE_ROLE_KEY,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      }
    );

    // Check session in Supabase
    const { data: session, error: sessionError } = await supabase
      .from('user_sessions')
      .select('*')
      .eq('session_id', sessionId)
      .eq('is_revoked', false)
      .single();

    if (sessionError || !session) {
      logger.warn(`Session not found or revoked - SessionID: ${sessionId}`);
      return c.json(
        {
          success: false,
          message: 'Session not found or has been revoked',
        },
        401
      );
    }

    // Check absolute timeout
    const expiresAt = new Date(session.expires_at);
    if (expiresAt < new Date()) {
      logger.info(
        `Session expired (absolute timeout) - SessionID: ${sessionId}`
      );

      // Mark as revoked in Supabase
      await supabase
        .from('user_sessions')
        .update({
          is_revoked: true,
          revocation_reason: 'ABSOLUTE_TIMEOUT',
        })
        .eq('session_id', sessionId);

      return c.json(
        {
          success: false,
          message: 'Session expired',
        },
        401
      );
    }

    // Check idle timeout (default 30 minutes = 1800 seconds)
    const SESSION_IDLE_TIMEOUT = 1800;
    const lastActivity = new Date(session.last_activity);
    const idleTime = (Date.now() - lastActivity.getTime()) / 1000;

    if (idleTime > SESSION_IDLE_TIMEOUT) {
      logger.info(
        `Session expired (idle timeout) - SessionID: ${sessionId}, IdleTime: ${idleTime}s`
      );

      // Mark as revoked in Supabase
      await supabase
        .from('user_sessions')
        .update({
          is_revoked: true,
          revocation_reason: 'IDLE_TIMEOUT',
        })
        .eq('session_id', sessionId);

      return c.json(
        {
          success: false,
          message: 'Session expired due to inactivity',
        },
        401
      );
    }

    // Update last activity (throttled to once per minute)
    const timeSinceLastUpdate = (Date.now() - lastActivity.getTime()) / 1000;
    if (timeSinceLastUpdate > 60) {
      await supabase
        .from('user_sessions')
        .update({ last_activity: new Date().toISOString() })
        .eq('session_id', sessionId);
    }

    // Add session expiry info to response headers
    const timeUntilExpiry = Math.floor(
      (expiresAt.getTime() - Date.now()) / 1000
    );
    c.header('X-Session-Expires-In', timeUntilExpiry.toString());
    c.header('X-Session-Idle-Timeout', SESSION_IDLE_TIMEOUT.toString());

    // Set user in context
    c.set('user', payload);
    logger.info(
      `Auth guard passed - UserID: ${payload.sub}, SessionID: ${sessionId}`
    );

    await next();
  } catch (error: any) {
    logger.error(`Auth guard error: ${error.message}`);
    return c.json(
      {
        success: false,
        message: 'Authentication failed',
      },
      401
    );
  }
};

/**
 * Sheet integration auth guard for Cloudflare Workers
 * Allows requests with valid sheet token OR falls back to standard auth
 */
export const workersSheetAuthGuard = async (c: any, next: any) => {
  const headerToken =
    c.req.header('x-sheet-token') ||
    c.req.header('x-trackwise-sheet-token') ||
    c.req.header('x-trackwise-integration-token');

  if (c.env.SHEET_SYNC_TOKEN) {
    if (headerToken !== c.env.SHEET_SYNC_TOKEN) {
      return workersAuthGuard(c, next);
    }

    const serviceUserId =
      c.env.SHEET_SYNC_USER_ID || c.env.SHEET_SYNC_REPORTER_ID || 'sheet-sync';

    c.set('user', {
      sub: serviceUserId,
      id: serviceUserId,
      role: 'admin',
      username: 'sheet-sync',
    });
    return next();
  }

  return workersAuthGuard(c, next);
};

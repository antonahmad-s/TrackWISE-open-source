// server/middleware/auth.middleware.ts - Authentication middleware
import { getCookie } from 'hono/cookie';
import { verifyJwt } from '../utils/jwt.utils';
import type { Context, Next } from 'hono';
import type { HonoContext } from '../types';

/**
 * Authentication middleware - verifies JWT token from cookie
 * Sets user payload in context if valid
 */
export const authMiddleware = async (c: Context<HonoContext>, next: Next) => {
  const token = getCookie(c, 'token');

  if (!token) {
    return c.json({ success: false, message: 'Unauthorized' }, 401);
  }

  const payload = await verifyJwt(token, c.env.JWT_SECRET);

  if (!payload) {
    return c.json({ success: false, message: 'Invalid token' }, 401);
  }

  c.set('user', payload);
  await next();
};

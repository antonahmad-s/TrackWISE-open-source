/* eslint-disable no-undef */
/* eslint-disable @typescript-eslint/no-explicit-any */
// server/index-refactored.ts - Refactored modular development server
import 'dotenv/config';
import { Hono } from 'hono';
import { logger as honoLogger } from 'hono/logger';
import { serve } from '@hono/node-server';
import { logger } from './services/logging';

// Import middleware
import { corsMiddleware } from './middleware/cors.middleware';
import { securityHeaders } from './middleware/security.middleware';
import { authGuard, sheetAuthGuard } from './middleware/guards';

// Import routes
import authRoutes from './routes/auth.routes';
import bugsRoutes from './routes/bugs.routes';
import usersRoutes from './routes/users.routes';
import notificationsRoutes from './routes/notifications.routes';
import parametersRoutes from './routes/parameters.routes';
import integrationsRoutes from './routes/integrations.routes';

// Validate critical environment variables
if (!process.env.DATABASE_URL || !process.env.JWT_SECRET) {
  logger.error('Missing critical environment variables');
  if (!process.env.DATABASE_URL) logger.error('Missing: DATABASE_URL');
  if (!process.env.JWT_SECRET) logger.error('Missing: JWT_SECRET');
  logger.info('Tip: Create .env file with: DATABASE_URL, JWT_SECRET');
  process.exit(1);
}
logger.info('✓ Critical environment variables present');

// Types
type Variables = {
  user: any;
};

// Initialize Hono app
const app = new Hono<{ Variables: Variables }>();

// ============================================
// GLOBAL MIDDLEWARE
// ============================================

// Request logging
app.use('*', honoLogger());

// CORS
app.use('*', corsMiddleware);

// Security headers
app.use('*', securityHeaders);

// ============================================
// HEALTH CHECK
// ============================================

app.get('/health', (c) =>
  c.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    service: 'trackwise-backend-refactored',
    version: '2.0.0',
  })
);

app.get('/api/health', (c) =>
  c.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    service: 'trackwise-backend-refactored',
    version: '2.0.0',
  })
);

// ============================================
// MODULAR ROUTES
// ============================================

// Auth routes (public)
app.route('/api/auth', authRoutes);

// Bugs routes (protected)
app.use('/api/bugs/*', authGuard as any);
app.route('/api/bugs', bugsRoutes);

// Users routes (protected)
app.use('/api/users/*', authGuard as any);
app.route('/api/users', usersRoutes);

// Notifications routes (protected)
app.use('/api/notifications/*', authGuard as any);
app.route('/api/notifications', notificationsRoutes);

// Parameters routes (protected)
app.use('/api/parameters/*', authGuard as any);
app.route('/api/parameters', parametersRoutes);

// Integrations routes (sheet auth)
app.use('/api/integrations/*', sheetAuthGuard as any);
app.route('/api/integrations', integrationsRoutes);

// ============================================
// START SERVER
// ============================================

const PORT = parseInt(process.env.PORT || '5002');

serve(
  {
    fetch: app.fetch,
    port: PORT,
  },
  (info) => {
    logger.info(
      `🚀 Refactored server running on http://localhost:${info.port}`
    );
    logger.info('✅ Modular routes loaded:');
    logger.info('   - /api/auth (public)');
    logger.info('   - /api/bugs (protected)');
    logger.info('   - /api/users (protected)');
    logger.info('   - /api/notifications (protected)');
    logger.info('   - /api/parameters (protected)');
    logger.info('   - /api/integrations (sheet auth)');
    logger.info('');
    logger.info('🎉 Backend refactoring complete - 100% modular!');
  }
);

// Export for testing
export default app;
export { authGuard, sheetAuthGuard };

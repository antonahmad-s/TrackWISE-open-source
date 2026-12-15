import { createClient, RedisClientType } from 'redis';
import { logger } from './lib/logger';

let redisClient: RedisClientType | null = null;

/**
 * Initialize Redis client for session management and token revocation
 */
export async function initializeRedis(): Promise<RedisClientType> {
  if (redisClient) {
    return redisClient;
  }

  // Get Redis configuration from environment
  const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';
  const redisPassword = process.env.REDIS_PASSWORD;

  try {
    logger.info('Initializing Redis connection...');

    // Create client configuration
    const clientConfig: any = {
      socket: {
        host: 'localhost',
        port: 6379,
        reconnectStrategy: (retries) => {
          if (retries > 10) {
            logger.error('Redis reconnection failed after 10 attempts');
            return new Error('Redis connection failed');
          }
          return Math.min(retries * 100, 3000);
        },
      },
    };

    // Add password if provided
    if (redisPassword) {
      clientConfig.password = redisPassword;
    }

    redisClient = createClient(clientConfig);

    redisClient.on('error', (err) => {
      logger.error('Redis Client Error', { error: err.message });
      // Don't throw here, just log
    });

    redisClient.on('ready', () => {
      logger.info('✅ Redis connected and ready');
    });

    redisClient.on('reconnecting', () => {
      logger.warn('⚠️ Redis reconnecting...');
    });

    redisClient.on('end', () => {
      logger.warn('❌ Redis connection closed');
    });

    await redisClient.connect();

    // Test connection
    await redisClient.ping();

    return redisClient;
  } catch (error: any) {
    logger.error('Failed to initialize Redis', { error: error.message });
    throw error;
  }
}

/**
 * Get Redis client instance (must be initialized first)
 */
export function getRedisClient(): RedisClientType {
  if (!redisClient) {
    throw new Error(
      'Redis client not initialized. Call initializeRedis() first.'
    );
  }
  return redisClient;
}

/**
 * Close Redis connection
 */
export async function closeRedis(): Promise<void> {
  if (redisClient) {
    await redisClient.quit();
    redisClient = null;
    logger.info('Redis connection closed');
  }
}

/**
 * Redis key patterns for session management
 */
export const REDIS_KEYS = {
  // Revoked sessions (TTL = remaining token lifetime)
  revokedSession: (sessionId: string) => `revoked:${sessionId}`,

  // Login rate limiting (TTL = 5 minutes)
  loginAttemptsAccount: (identifier: string) =>
    `login_attempts_account:${identifier.toLowerCase().slice(0, 254)}`,
  loginAttempts: (identifier: string, ip: string) =>
    `login_attempts:${identifier}:${ip}`,

  // Refresh rate limiting (TTL = 1 minute)
  refreshAttempts: (sessionId: string) => `refresh_attempts:${sessionId}`,

  // Token family tracking (for rotation)
  tokenFamily: (familyId: string) => `token_family:${familyId}`,

  // Security events (TTL = 24 hours)
  securityEvent: (userId: string, timestamp: number) =>
    `security_event:${userId}:${timestamp}`,
} as const;

export { redisClient };

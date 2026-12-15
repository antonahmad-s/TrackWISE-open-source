// server/config/env.ts
import { z } from 'zod';
import { logger } from '../lib/logger';

/**
 * Environment Variable Validation Schema
 *
 * This ensures all required environment variables are present and valid
 * before the application starts. Prevents runtime errors from missing config.
 *
 * @see https://zod.dev for validation syntax
 */

// Helper: Transform string boolean to actual boolean
const stringToBoolean = z
  .string()
  .transform((val) => val === 'true')
  .optional()
  .default('false')
  .transform((val) => val === 'true');

// Helper: Validate minimum secret length (64 chars for crypto strength)
const strongSecret = z.string().min(64, {
  message: 'Secret must be at least 64 characters for cryptographic strength',
});

// Helper: Validate URL format
const urlString = z.string().url({
  message: 'Must be a valid URL',
});

// Main environment schema
const envSchema = z.object({
  // ============================================
  // 🗄️ DATABASE CONFIGURATION
  // ============================================
  DATABASE_URL: urlString.refine(
    (url) => url.startsWith('postgresql://') || url.startsWith('postgres://'),
    { message: 'DATABASE_URL must be a PostgreSQL connection string' }
  ),

  // ============================================
  // 🔐 SUPABASE CONFIGURATION (Optional)
  // ============================================
  SUPABASE_URL: urlString.optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
  SUPABASE_ANON_KEY: z.string().optional(),

  // ============================================
  // 🖥️ SERVER CONFIGURATION
  // ============================================
  PORT: z
    .string()
    .default('5000')
    .transform((val) => parseInt(val, 10))
    .refine((port) => port > 0 && port < 65536, {
      message: 'PORT must be between 1 and 65535',
    }),

  NODE_ENV: z
    .enum(['development', 'production', 'test'])
    .default('development'),

  BASE_URL: urlString,

  // ============================================
  // 🔑 SECURITY SECRETS
  // ============================================
  SESSION_SECRET: strongSecret,
  JWT_ACCESS_SECRET: strongSecret,
  JWT_REFRESH_SECRET: strongSecret,
  JWT_SECRET: strongSecret, // Legacy compatibility

  // JWT Configuration
  JWT_ACCESS_EXPIRY: z.string().default('30m'),
  JWT_REFRESH_EXPIRY: z.string().default('7d'),

  // Session Configuration
  SESSION_MAX_AGE_DAYS: z
    .string()
    .default('7')
    .transform((val) => parseInt(val, 10))
    .refine((days) => days > 0 && days <= 365, {
      message: 'SESSION_MAX_AGE_DAYS must be between 1 and 365',
    }),

  // ============================================
  // 🔴 REDIS CONFIGURATION (Optional)
  // ============================================
  REDIS_URL: z.string().optional(),
  REDIS_HOST: z.string().optional(),
  REDIS_PORT: z
    .string()
    .optional()
    .transform((val) => (val ? parseInt(val, 10) : undefined)),
  REDIS_PASSWORD: z.string().optional(),
  REDIS_DB: z
    .string()
    .default('0')
    .transform((val) => parseInt(val, 10)),
  REDIS_TLS: stringToBoolean,
  REDIS_CONNECT_TIMEOUT: z
    .string()
    .default('10000')
    .transform((val) => parseInt(val, 10)),
  REDIS_COMMAND_TIMEOUT: z
    .string()
    .default('5000')
    .transform((val) => parseInt(val, 10)),

  // Redis Feature Flags
  ENABLE_REDIS_RATE_LIMITING: stringToBoolean,
  ENABLE_REDIS_CACHING: stringToBoolean,
  ENABLE_DISTRIBUTED_LOCKS: stringToBoolean,

  // Redis Rate Limiting
  RATE_LIMIT_EMAIL_MAX: z
    .string()
    .default('10')
    .transform((val) => parseInt(val, 10)),
  RATE_LIMIT_EMAIL_WINDOW: z
    .string()
    .default('60000')
    .transform((val) => parseInt(val, 10)),
  RATE_LIMIT_TELEGRAM_MAX: z
    .string()
    .default('20')
    .transform((val) => parseInt(val, 10)),
  RATE_LIMIT_TELEGRAM_WINDOW: z
    .string()
    .default('60000')
    .transform((val) => parseInt(val, 10)),
  RATE_LIMIT_API_MAX: z
    .string()
    .default('100')
    .transform((val) => parseInt(val, 10)),
  RATE_LIMIT_API_WINDOW: z
    .string()
    .default('60000')
    .transform((val) => parseInt(val, 10)),
  RATE_LIMIT_WEBHOOK_MAX: z
    .string()
    .default('50')
    .transform((val) => parseInt(val, 10)),
  RATE_LIMIT_WEBHOOK_WINDOW: z
    .string()
    .default('60000')
    .transform((val) => parseInt(val, 10)),
  RATE_LIMIT_BLOCK_DURATION: z
    .string()
    .default('300000')
    .transform((val) => parseInt(val, 10)),

  // ============================================
  // 📧 EMAIL CONFIGURATION
  // ============================================
  SMTP_HOST: z.string().min(1, 'SMTP_HOST is required'),
  SMTP_PORT: z
    .string()
    .transform((val) => parseInt(val, 10))
    .refine((port) => port > 0 && port < 65536, {
      message: 'SMTP_PORT must be between 1 and 65535',
    }),
  SMTP_SECURE: stringToBoolean,
  SMTP_USER: z.string().min(1, 'SMTP_USER is required'),
  SMTP_PASS: z.string().min(1, 'SMTP_PASS is required'),
  EMAIL_FROM: z.string().email('EMAIL_FROM must be a valid email'),

  // MailerSend API
  MAILERSEND_API_KEY: z.string().optional(),
  MAILERSEND_BASE_URL: z.string().url().optional(),
  MAILERSEND_FROM_EMAIL: z.string().email().optional(),
  MAILERSEND_FROM_NAME: z.string().optional(),

  // MailerSend Templates (optional)
  MAILERSEND_TEMPLATE_BUG_ASSIGNED: z.string().optional(),
  MAILERSEND_TEMPLATE_BUG_STATUS_CHANGED: z.string().optional(),
  MAILERSEND_TEMPLATE_BUG_COMMENTED: z.string().optional(),
  MAILERSEND_TEMPLATE_BUG_CREATED: z.string().optional(),
  MAILERSEND_TEMPLATE_BUG_UPDATED: z.string().optional(),

  // ============================================
  // 🤖 AI CONFIGURATION (Optional)
  // ============================================
  GEMINI_API_KEY: z.string().optional(),

  // ============================================
  // 📁 FILE UPLOAD LIMITS
  // ============================================
  PROFILE_PHOTO_MAX_SIZE_MB: z
    .string()
    .default('5')
    .transform((val) => parseInt(val, 10))
    .refine((size) => size > 0 && size <= 100, {
      message: 'PROFILE_PHOTO_MAX_SIZE_MB must be between 1 and 100',
    }),
  BUG_ATTACHMENT_MAX_SIZE_MB: z
    .string()
    .default('10')
    .transform((val) => parseInt(val, 10))
    .refine((size) => size > 0 && size <= 100, {
      message: 'BUG_ATTACHMENT_MAX_SIZE_MB must be between 1 and 100',
    }),
  DOCUMENT_MAX_SIZE_MB: z
    .string()
    .default('20')
    .transform((val) => parseInt(val, 10))
    .refine((size) => size > 0 && size <= 100, {
      message: 'DOCUMENT_MAX_SIZE_MB must be between 1 and 100',
    }),

  // ============================================
  // 🛡️ RATE LIMITING
  // ============================================
  LOGIN_RATE_LIMIT_WINDOW_MS: z
    .string()
    .default('3600000')
    .transform((val) => parseInt(val, 10)),
  LOGIN_RATE_LIMIT_MAX: z
    .string()
    .default('5')
    .transform((val) => parseInt(val, 10)),

  // ============================================
  // ☁️ AWS S3 CONFIGURATION (Optional)
  // ============================================
  S3_ENABLED: stringToBoolean,
  AWS_REGION: z.string().optional(),
  AWS_ACCESS_KEY_ID: z.string().optional(),
  AWS_SECRET_ACCESS_KEY: z.string().optional(),
  S3_BUCKET_NAME: z.string().optional(),
});

// Export the inferred type
export type Env = z.infer<typeof envSchema>;

/**
 * Validate and parse environment variables
 *
 * @throws {Error} If validation fails with detailed error message
 * @returns {Env} Validated and typed environment variables
 */
export function validateEnv(): Env {
  try {
    const parsed = envSchema.parse(process.env);

    logger.info('✅ Environment variables validated successfully');

    // Log non-sensitive config in development
    if (parsed.NODE_ENV === 'development') {
      logger.debug('Environment configuration:', {
        NODE_ENV: parsed.NODE_ENV,
        PORT: parsed.PORT,
        DATABASE: parsed.DATABASE_URL ? 'Connected' : 'Not configured',
        REDIS: parsed.REDIS_URL ? 'Enabled' : 'Disabled',
        SMTP: parsed.SMTP_HOST ? 'Configured' : 'Not configured',
        S3: parsed.S3_ENABLED ? 'Enabled' : 'Disabled',
      });
    }

    return parsed;
  } catch (error) {
    if (error instanceof z.ZodError) {
      logger.error('❌ Environment variable validation failed:');

      error.errors.forEach((err) => {
        const path = err.path.join('.');
        logger.error(`   • ${path}: ${err.message}`);
      });

      logger.error('\n💡 Tips:');
      logger.error('   1. Copy .env.example to .env.local');
      logger.error('   2. Fill in all required values');
      logger.error(
        "   3. Generate strong secrets: node -e \"console.log(require('crypto').randomBytes(64).toString('hex'))\""
      );
      logger.error('   4. Check for typos in variable names\n');

      process.exit(1);
    }

    throw error;
  }
}

/**
 * Validate specific environment variables for Workers/Edge runtime
 * (Cloudflare Workers doesn't have process.env at build time)
 */
export function validateWorkerEnv(env: Record<string, unknown>): Env {
  try {
    return envSchema.parse(env);
  } catch (error) {
    if (error instanceof z.ZodError) {
      console.error('Worker environment validation failed:', error.errors);
    }
    throw error;
  }
}

// Singleton instance - validate once at startup
let envInstance: Env | null = null;

/**
 * Get validated environment variables (singleton)
 * Call this after validateEnv() has been run
 */
export function getEnv(): Env {
  if (!envInstance) {
    envInstance = validateEnv();
  }
  return envInstance;
}

/**
 * Check if Redis is properly configured
 */
export function isRedisConfigured(env: Env): boolean {
  return !!(env.REDIS_URL || (env.REDIS_HOST && env.REDIS_PORT));
}

/**
 * Check if S3 is properly configured
 */
export function isS3Configured(env: Env): boolean {
  return !!(
    env.S3_ENABLED &&
    env.AWS_REGION &&
    env.AWS_ACCESS_KEY_ID &&
    env.AWS_SECRET_ACCESS_KEY &&
    env.S3_BUCKET_NAME
  );
}

/**
 * Check if MailerSend is properly configured
 */
export function isMailerSendConfigured(env: Env): boolean {
  return !!(env.MAILERSEND_API_KEY && env.MAILERSEND_FROM_EMAIL);
}

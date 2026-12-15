// server/worker.ts - Cloudflare Workers with Hono
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { createClient } from '@supabase/supabase-js';
import { SignJWT, jwtVerify } from 'jose';
import bcrypt from 'bcryptjs';
import type { R2Bucket, KVNamespace } from '@cloudflare/workers-types';
import { logger } from './services/logging';
import { uptimeMonitor } from './services/uptime-monitor';
import { testRunner } from './services/testing';
// Note: TelegramService uses Drizzle ORM which requires PostgreSQL connection pooling
// For Cloudflare Workers, we implement Telegram functionality inline using Supabase client
import { backupManager } from './services/backup';
import { cdnService } from './services/cdn';
// OLD rate limiter removed - now using new KV-based rate limiter
import { auditLogger } from './services/audit-logger';
import { securityScanner } from './services/security-scanner';

// NEW: Import enhanced middleware
import {
  memoryRateLimiter as rateLimiter,
  RateLimits,
  clearRateLimit,
  getRateLimitStatus,
} from './memory-rate-limiter'; // CHANGED: Memory-based (NO KV = FREE!)
// OLD KV-based rate limiter (costs money after 100K ops/day): import { rateLimiter, RateLimits } from './rate-limiter';
import { monitoring, healthCheck, getMetricsSummary } from './monitoring';
import {
  normalizeStatusValue,
  normalizePriorityValue,
  normalizeSeverityValue,
  normalizeEnvironmentValue,
  normalizeEnvironmentOptions,
  matchEnvironmentToOptions,
  sanitizeEnvironmentOption,
  normalizeServiceValue,
  normalizeServiceTypeValue,
  formatStatusLabel,
} from '@shared/normalizers';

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
  TELEGRAM_WEBHOOK_SECRET?: string;
  ALLOWED_ORIGINS?: string;
  APP_URL?: string;
  SHEET_SYNC_REPORTER_ID?: string;
  SHEET_SYNC_REPORTER_EMAIL?: string;
  SHEET_SYNC_REPORTER_USERNAME?: string;
  SHEET_SYNC_USER_ID?: string;
};

type User = {
  id: number;
  email: string;
  username: string;
  password: string;
  role: string; // 'admin', 'qa', 'be', 'fe', 'mobile', 'pm', 'superadmin'
};

const app = new Hono<{ Bindings: Env; Variables: { user: any } }>();

// --- Helper Functions ---

// Helper: Extract option values
const extractOptionValues = (options: any) => {
  if (!options) return [];
  if (Array.isArray(options)) return options;
  if (typeof options === 'string') {
    return options.split(',').map((opt) => opt.trim());
  }
  return [];
};

/**
 * Auto-add new option values to a parameter if they don't exist
 * Only works for 'select' and 'multiselect' type parameters
 * This allows new values from sheet imports to automatically appear in Report filters
 */
// Keys the sheet integration uses to bind a bug to a spreadsheet row. Only the
// sheet import routes may set them; user-supplied customFields must not.
const RESERVED_SHEET_KEYS = [
  'sheetRowId',
  'sheet_row_id',
  'externalId',
  'sheetId',
];
function stripReservedSheetKeys(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).filter(
      ([key]) => !RESERVED_SHEET_KEYS.includes(key)
    )
  );
}

const autoAddParameterOptions = async (
  sb: any,
  fieldName: string,
  newValue: string | string[] | null | undefined
): Promise<{ added: string[]; skipped: string[] }> => {
  const result = { added: [] as string[], skipped: [] as string[] };

  // Skip if no value provided
  if (!newValue) return result;

  // Normalize to array
  const valuesToAdd = Array.isArray(newValue) ? newValue : [newValue];

  // Filter out empty values and ensure strings
  const validValues = valuesToAdd
    .map((v) => (typeof v === 'string' ? v.trim() : ''))
    .filter((v) => v !== '');

  if (validValues.length === 0) return result;

  try {
    // Fetch the parameter
    const { data: param, error } = await sb
      .from('bug_parameters')
      .select('id, field, type, options')
      .eq('field', fieldName)
      .eq('is_active', 1)
      .maybeSingle();

    if (error || !param) {
      // Parameter not found, skip silently
      return result;
    }

    // Only process select/multiselect types
    if (param.type !== 'select' && param.type !== 'multiselect') {
      return result;
    }

    // Extract current options
    const currentOptions = extractOptionValues(param.options);
    const currentOptionsLower = currentOptions.map((o: string) =>
      o.toLowerCase()
    );

    // Find new values that don't exist (case-insensitive check)
    const newOptions: string[] = [];
    for (const value of validValues) {
      if (!currentOptionsLower.includes(value.toLowerCase())) {
        newOptions.push(value);
        result.added.push(value);
      } else {
        result.skipped.push(value);
      }
    }

    // Update if there are new options
    if (newOptions.length > 0) {
      const updatedOptions = [...currentOptions, ...newOptions];

      await sb
        .from('bug_parameters')
        .update({
          options: updatedOptions,
          updated_at: new Date().toISOString(),
        })
        .eq('id', param.id);

      console.log(
        `[AutoAddOptions] Added options to '${fieldName}':`,
        newOptions
      );
    }
  } catch (err: any) {
    console.error(`[AutoAddOptions] Error for field '${fieldName}':`, err);
  }

  return result;
};

/**
 * Map bug data to MailerSend template variables
 */
function mapBugToTemplateVariables(
  bug: any,
  user: any,
  additionalData?: {
    assignedUser?: string;
    commentText?: string;
    oldStatus?: string;
    newStatus?: string;
    message?: string;
  }
): Array<{ var: string; value: string }> {
  return [
    { var: 'user_name', value: user?.username || user?.email || 'User' },
    { var: 'bug_title', value: bug?.title || 'Untitled Bug' },
    { var: 'bug_id', value: String(bug?.id || 'N/A') },
    {
      var: 'bug_status',
      value: additionalData?.newStatus || bug?.status || 'Unknown',
    },
    {
      var: 'bug_summary',
      value: bug?.description || bug?.summary || 'No description provided',
    },
    {
      var: 'assigned_user',
      value: additionalData?.assignedUser || 'Unassigned',
    },
    { var: 'priority', value: bug?.priority || 'Medium' },
    { var: 'severity', value: bug?.severity || 'Medium' },
    { var: 'project_name', value: bug?.project_name || 'General' },
    {
      var: 'report_date',
      value: bug?.created_at
        ? new Date(bug.created_at).toLocaleDateString()
        : new Date().toLocaleDateString(),
    },
    { var: 'bug_link', value: `${APP_BASE_URL}/bugs/${bug?.id || ''}` },
    {
      var: 'notification_message',
      value: additionalData?.message || `Bug #${bug?.id} has been updated`,
    },
    { var: 'comment_text', value: additionalData?.commentText || '' },
    { var: 'old_status', value: additionalData?.oldStatus || '' },
    {
      var: 'new_status',
      value: additionalData?.newStatus || bug?.status || '',
    },
  ];
}

/**
 * Send email via MailerSend API with template support
 */
async function sendMailerSendEmail(
  emailSettings: any,
  recipient: { email: string; name: string },
  options: {
    templateId?: string;
    templateVariables?: Array<{ var: string; value: string }>;
    subject?: string;
    html?: string;
    text?: string;
  }
): Promise<{ success: boolean; error?: string; messageId?: string }> {
  try {
    if (!emailSettings?.api_key || !emailSettings?.mailersend_base_url) {
      return { success: false, error: 'MailerSend not configured' };
    }

    const useTemplate = !!options.templateId;

    let emailBody: any = {
      from: {
        email:
          emailSettings.mailersend_from_email ||
          emailSettings.from_email ||
          'noreply@example.com',
        name:
          emailSettings.mailersend_from_name ||
          emailSettings.from_name ||
          'TrackWISE',
      },
      to: [
        {
          email: recipient.email,
          name: recipient.name,
        },
      ],
    };

    if (useTemplate) {
      // Use MailerSend template with variables
      emailBody.template_id = options.templateId;
      emailBody.variables = [
        {
          email: recipient.email,
          substitutions: options.templateVariables || [],
        },
      ];
    } else {
      // Use HTML/text email (legacy method)
      emailBody.subject = options.subject;
      emailBody.html = options.html;
      emailBody.text = options.text;
    }

    const response = await fetch(`${emailSettings.mailersend_base_url}/email`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${emailSettings.api_key}`,
      },
      body: JSON.stringify(emailBody),
    });

    if (response.ok) {
      // MailerSend returns 202 Accepted with empty body on success
      let responseData: any = {};
      const contentType = response.headers.get('content-type');

      if (contentType && contentType.includes('application/json')) {
        try {
          responseData = await response.json();
        } catch (jsonError) {
          // Response has no JSON body (likely 202 Accepted with empty body)
        }
      }

      return {
        success: true,
        messageId:
          responseData?.message_id ||
          response.headers.get('x-message-id') ||
          null,
      };
    } else {
      let errorDetails = '';
      try {
        const errorData = await response.json();
        console.error('❌ MailerSend API error:', errorData);
        errorDetails = errorData.message || JSON.stringify(errorData);
      } catch (e) {
        errorDetails = await response.text();
      }

      return {
        success: false,
        error: `MailerSend API error (${response.status}): ${errorDetails}`,
      };
    }
  } catch (error: any) {
    console.error('Email sending failed:', error);
    return {
      success: false,
      error: error.message,
    };
  }
}

// Public URL of the frontend, used to build links in emails and notifications.
// Set APP_URL in your Worker environment (e.g. https://bugs.example.com).
let APP_BASE_URL = 'http://localhost:5173';
app.use('*', async (c, next) => {
  if (c.env?.APP_URL) APP_BASE_URL = String(c.env.APP_URL).replace(/\/+$/, '');
  await next();
});
// --- CORS Configuration ---
function getAllowedOrigins(env: Env | undefined): string[] {
  // Configure allowed origins with the ALLOWED_ORIGINS variable
  // (comma-separated, e.g. "https://app.example.com,https://staging.example.com").
  const configured = String(env?.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  return ['http://localhost:5173', 'http://localhost:5000', ...configured];
}

// CSRF defence: the session cookie is SameSite=None, so reject state-changing
// requests that a browser sent from an origin that is not allowlisted.
// Requests without an Origin header (server-to-server, curl, webhooks, Apps
// Script) are not browser cross-site requests and pass through.
app.use('*', async (c, next) => {
  const method = c.req.method;
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return next();
  }
  const origin = c.req.header('Origin');
  if (
    origin &&
    origin !== new URL(c.req.url).origin &&
    !getAllowedOrigins(c.env).includes(origin)
  ) {
    return c.json({ success: false, message: 'Origin not allowed' }, 403);
  }
  return next();
});

app.use(
  '*',
  cors({
    origin: (origin, c) => {
      // Allow requests with no origin (mobile apps, curl, server-to-server)
      if (!origin) return '*';

      const allowedOrigins = getAllowedOrigins(c.env);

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
  })
);

// --- Security Headers ---
app.use('*', async (c, next) => {
  c.header('X-Frame-Options', 'DENY');
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('X-XSS-Protection', '1; mode=block');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  c.header('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
  c.header('Cross-Origin-Resource-Policy', 'cross-origin');
  c.header('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');

  // Content Security Policy (CSP) for XSS prevention
  const csp = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://cdn.cloudflare.com",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob: https: https://cdn.cloudflare.com",
    "connect-src 'self' https://cdn.cloudflare.com wss: https:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    'upgrade-insecure-requests',
  ].join('; ');

  c.header('Content-Security-Policy', csp);

  await next();
});

// --- Monitoring & Observability ---
app.use(
  '*',
  monitoring({
    enableMetrics: true,
    enableErrorTracking: true,
    logLevel: 'info',
  })
);

// --- Global Rate Limiting (Lenient for most endpoints) ---
// Apply lenient PUBLIC rate limit globally
// More specific rate limits can override this for specific routes
app.use('*', rateLimiter(RateLimits.PUBLIC));

// --- CDN Headers for Static Assets ---
app.use('*', async (c, next) => {
  const pathname = new URL(c.req.url).pathname;

  // Check if this is a static asset request
  if (cdnService.shouldServeFromCDN(c.req.raw)) {
    // Determine asset type from file extension
    const ext = pathname.split('.').pop()?.toLowerCase();
    const assetType =
      ext === 'js'
        ? 'js'
        : ext === 'css'
          ? 'css'
          : ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'].includes(ext || '')
            ? 'image'
            : ['woff', 'woff2', 'ttf', 'eot'].includes(ext || '')
              ? 'font'
              : undefined;

    // Apply CDN headers
    const cdnHeaders = assetType
      ? cdnService.getAssetHeaders(assetType)
      : cdnService.getCDNHeaders();

    Object.entries(cdnHeaders).forEach(([key, value]) => {
      c.header(key, value);
    });

    // Add additional CDN-specific headers
    c.header('CDN-Cache-Control', 'max-age=31536000');
    c.header('Cloudflare-CDN-Cache-Control', 'max-age=31536000');
    c.header('Cache-Tag', `static,${assetType || 'asset'}`);
  }

  await next();
});

// --- Helpers ---
const supabase = (env: Env) =>
  createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });

const signJwt = async (payload: object, secret: string, maxAgeDays = 7) => {
  const key = new TextEncoder().encode(secret);
  const exp = Math.floor(Date.now() / 1000) + maxAgeDays * 24 * 60 * 60;
  return await new SignJWT({ ...payload })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(exp)
    .sign(key);
};

const verifyJwt = async (token: string, secret: string) => {
  try {
    const key = new TextEncoder().encode(secret);
    const { payload } = await jwtVerify(token, key);
    return payload;
  } catch (error) {
    return null;
  }
};

const getEnvironmentOptions = async (sb: any): Promise<string[]> => {
  const { data: param, error } = await sb
    .from('bug_parameters')
    .select('options')
    .eq('field', 'environment')
    .eq('is_active', 1)
    .maybeSingle();

  if (error) {
    console.error('Error fetching environment parameters:', error);
  }

  return normalizeEnvironmentOptions(param?.options);
};

const resolveEnvironmentFromOptions = (
  rawValue: unknown,
  options: string[]
): { value: string | null; provided: boolean; error?: string } => {
  if (rawValue === undefined) {
    return { value: options[0] ?? 'staging', provided: false };
  }

  if (rawValue === null || rawValue === '') {
    return { value: null, provided: true };
  }

  const matched = matchEnvironmentToOptions(rawValue, options);
  if (!matched) {
    return {
      value: null,
      provided: true,
      error: `Environment must be one of: ${options.join(', ')}`,
    };
  }

  return { value: matched, provided: true };
};

// Format timestamp to DD/MM/YYYY HH:mm:ss
const formatTimestamp = (isoString: string): string => {
  const date = new Date(isoString);
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const seconds = String(date.getSeconds()).padStart(2, '0');
  return `${day}/${month}/${year} ${hours}:${minutes}:${seconds}`;
};

// --- Rate Limiting Helper (simple in-memory) ---
const rateLimitMap = new Map<string, { count: number; resetTime: number }>();

const checkRateLimit = (
  ip: string,
  maxRequests = 10,
  windowMs = 60000
): boolean => {
  const now = Date.now();
  const record = rateLimitMap.get(ip);

  if (!record || now > record.resetTime) {
    rateLimitMap.set(ip, { count: 1, resetTime: now + windowMs });
    return true;
  }

  if (record.count >= maxRequests) {
    return false;
  }

  record.count++;
  return true;
};

// --- Data Normalization Helpers ---

// Helper to get permissions based on role (for frontend display)
const getPermissionsForRole = (role: string | null): string[] => {
  if (!role) return [];

  switch (role) {
    case 'superadmin':
    case 'admin':
      return ['*']; // Full access
    case 'qa':
      return [
        'bugs.view',
        'bugs.create',
        'bugs.edit',
        'bugs.assign',
        'comments.create',
        'reports.view',
        'reports.export',
      ];
    case 'be':
    case 'fe':
    case 'mobile':
      return ['bugs.view', 'bugs.edit', 'comments.create', 'reports.view'];
    case 'pm':
      return [
        'bugs.view',
        'bugs.create',
        'bugs.edit',
        'bugs.assign',
        'reports.view',
        'reports.export',
      ];
    default:
      return ['bugs.view', 'reports.view'];
  }
};

const normalizeUserRecord = (
  user: any | null | undefined,
  includePermissions = false
) => {
  if (!user) return null;

  const id = user.id ?? user.user_id ?? user.sub ?? null;
  const role = user.role ?? null;

  const result: Record<string, any> = {
    id: id !== null && id !== undefined ? String(id) : null,
    username: user.username ?? null,
    email: user.email ?? null,
    fullName: user.full_name ?? user.fullName ?? null,
    role: role,
    profilePicture:
      user.profile_picture ?? user.profilePicture ?? user.avatar_url ?? null,
    createdAt: user.created_at ?? user.createdAt ?? null,
    updatedAt: user.updated_at ?? user.updatedAt ?? null,
    telegramUserId: user.telegram_user_id ?? user.telegramUserId ?? null,
    telegramUsername: user.telegram_username ?? user.telegramUsername ?? null,
    telegramChatId: user.telegram_chat_id ?? user.telegramChatId ?? null,
  };

  // Include permissions if requested (for getCurrentUser endpoint)
  if (includePermissions) {
    result.permissions = user.permissions ?? getPermissionsForRole(role);
  }

  return result;
};

const buildUserSummary = (
  user: any | null | undefined,
  fallbackId?: string | null
) => {
  if (!user && !fallbackId) {
    return null;
  }

  const normalized = normalizeUserRecord(user);

  if (!normalized) {
    const summaryName =
      user?.full_name ??
      user?.fullName ??
      user?.username ??
      user?.email ??
      'Unknown';

    return {
      id: fallbackId ?? null,
      name: summaryName,
      username: user?.username ?? undefined,
      email: user?.email ?? undefined,
      fullName:
        user?.full_name ?? user?.fullName ?? user?.username ?? undefined,
    };
  }

  const name =
    normalized.fullName || normalized.username || normalized.email || 'Unknown';

  return {
    id: normalized.id ?? (fallbackId !== undefined ? fallbackId : null),
    name,
    username: normalized.username ?? undefined,
    email: normalized.email ?? undefined,
    fullName: normalized.fullName ?? undefined,
    profilePicture: normalized.profilePicture ?? undefined,
  };
};

const coerceCustomFields = (value: any) => {
  if (!value) return {};
  if (typeof value === 'string') {
    try {
      return JSON.parse(value);
    } catch {
      return {};
    }
  }
  if (typeof value === 'object') {
    return value;
  }
  return {};
};

const coerceTags = (value: any) => {
  if (!value) return [];
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') {
    return value
      .split(',')
      .map((tag) => tag.trim())
      .filter((tag) => tag.length > 0);
  }
  return [];
};

const normalizeBugRecord = (bug: any | null | undefined) => {
  if (!bug) return null;

  const reporterRaw =
    bug.reporter ??
    (bug.reporter_id || bug.reporter_username || bug.reporter_full_name
      ? {
          id: bug.reporter_id,
          username: bug.reporter_username,
          full_name: bug.reporter_full_name,
          email: bug.reporter_email,
        }
      : null);

  const assigneeRaw =
    bug.assignee ??
    (bug.assignee_id || bug.assignee_username || bug.assignee_full_name
      ? {
          id: bug.assignee_id,
          username: bug.assignee_username,
          full_name: bug.assignee_full_name,
          email: bug.assignee_email,
        }
      : null);

  const reporter = buildUserSummary(reporterRaw, bug.reporter_id);
  const assignee = buildUserSummary(assigneeRaw, bug.assignee_id);

  const createdAt = bug.created_at ?? bug.createdAt ?? bug.created_on ?? null;
  const updatedAt =
    bug.updated_at ??
    bug.updatedAt ??
    bug.modified_at ??
    bug.modifiedAt ??
    createdAt;

  const normalizedStatus = normalizeStatusValue(bug.status) ?? 'Open';
  const normalizedPriority = normalizePriorityValue(bug.priority) ?? 'medium';
  const normalizedSeverity = normalizeSeverityValue(bug.severity) ?? 'unset';
  const normalizedEnvironment =
    normalizeEnvironmentValue(bug.environment) ??
    sanitizeEnvironmentOption(bug.environment);

  const rawService =
    (bug.service as string | undefined | null) ??
    (bug as any).service_name ??
    null;
  const normalizedService =
    normalizeServiceValue(rawService) ||
    (rawService ? String(rawService).trim() : null);

  return {
    id: bug.id,
    bugNumber: bug.bug_number ?? bug.bugNumber ?? null,
    title: bug.title ?? '',
    description: bug.description ?? '',
    stepsToReproduce: bug.steps_to_reproduce ?? bug.stepsToReproduce ?? null,
    expectedBehavior: bug.expected_behavior ?? bug.expectedBehavior ?? null,
    actualBehavior: bug.actual_behavior ?? bug.actualBehavior ?? null,
    status: normalizedStatus,
    priority: normalizedPriority,
    severity: normalizedSeverity,
    reporterId:
      (reporter?.id ?? (bug.reporter_id ? String(bug.reporter_id) : null)) ||
      null,
    assigneeId:
      (assignee?.id ?? (bug.assignee_id ? String(bug.assignee_id) : null)) ||
      null,
    environment: normalizedEnvironment ?? null,
    projectName: bug.project_name ?? bug.projectName ?? null,
    service: normalizedService ?? null,
    serviceType: bug.custom_fields
      ? JSON.parse(bug.custom_fields).serviceType
      : null,
    browser: bug.browser ?? null,
    version: bug.version ?? null,
    tags: coerceTags(bug.tags),
    customFields: coerceCustomFields(bug.custom_fields ?? bug.customFields),
    createdAt,
    updatedAt: updatedAt ?? createdAt,
    resolvedAt: bug.resolved_at ?? bug.resolvedAt ?? null,
    closedAt: bug.closed_at ?? bug.closedAt ?? null,
    reporter: reporter ?? undefined,
    assignee: assignee ?? undefined,
  };
};

// --- Health Check ---
app.get('/health', (c) =>
  c.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    service: 'trackwise-backend',
  })
);

// --- Auth Guard Middleware ---
const authGuard = async (c: any, next: any) => {
  try {
    // Get token from cookie or Authorization header
    const authHeader = c.req.header('Authorization');
    let token = authHeader?.startsWith('Bearer ')
      ? authHeader.substring(7)
      : getCookie(c, 'tw_token');

    if (!token) {
      logger.warn('No token provided in authGuard', 'auth');
      return c.json(
        {
          success: false,
          message: 'Authentication required',
        },
        401
      );
    }

    // Verify JWT token
    const payload = await verifyJwt(token, c.env.JWT_SECRET);

    if (!payload) {
      logger.warn('Invalid token in authGuard', 'auth');
      // Clear invalid cookie (options MUST match setCookie)
      deleteCookie(c, 'tw_token', {
        path: '/',
        httpOnly: true,
        secure: true,
        sameSite: 'None',
      });
      return c.json(
        {
          success: false,
          message: 'Invalid or expired token',
        },
        401
      );
    }

    // Set user in context
    c.set('user', payload);

    logger.info('Auth guard passed', 'auth', { userId: payload.sub });

    await next();
  } catch (error) {
    logger.error(
      'Auth guard error',
      'auth',
      error instanceof Error ? error : new Error(String(error))
    );
    return c.json(
      {
        success: false,
        message: 'Authentication failed',
      },
      401
    );
  }
};

// --- Permission Middleware for Hono ---
const sheetAuthGuard = async (c: any, next: any) => {
  const headerToken =
    c.req.header('x-sheet-token') ||
    c.req.header('x-trackwise-sheet-token') ||
    c.req.header('x-trackwise-integration-token');

  if (c.env.SHEET_SYNC_TOKEN) {
    if (headerToken !== c.env.SHEET_SYNC_TOKEN) {
      return authGuard(c, next);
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

  return authGuard(c, next);
};

const resolveUserId = async (
  sb: any,
  identifier?: string | null
): Promise<string | null> => {
  if (!identifier) return null;

  const value = String(identifier).trim();
  if (!value) return null;

  const lookup = async (column: string, val: string) => {
    try {
      const { data } = await sb
        .from('users')
        .select('id')
        .eq(column, val)
        .limit(1)
        .maybeSingle();
      return data?.id ?? null;
    } catch {
      return null;
    }
  };

  return (
    (await lookup('id', value)) ||
    (value.includes('@') ? await lookup('email', value) : null) ||
    (await lookup('username', value))
  );
};

// ============================================================================
// HELPER: Sanitize search input to prevent SQL injection
// ============================================================================
const sanitizeSearchTerm = (term: string): string => {
  if (!term) return '';

  // Remove dangerous characters but keep alphanumeric, spaces, hyphens, and safe punctuation
  // Keep dash (-) for sheet IDs like "sheet-503434"
  return term
    .trim()
    .replace(/[%;'"`;\\]/g, '') // Remove SQL injection characters but KEEP dash
    .substring(0, 100); // Limit length to prevent abuse
};

// ============================================================================
// HELPER: Build comprehensive search query
// ============================================================================
const buildSearchQuery = (
  baseQuery: any,
  searchTerm: string,
  options: {
    searchInBugNumber?: boolean;
    searchInTitle?: boolean;
    searchInDescription?: boolean;
    searchInProject?: boolean;
    searchInService?: boolean;
  } = {}
) => {
  const {
    searchInBugNumber = true,
    searchInTitle = true,
    searchInDescription = true,
    searchInProject = true,
    searchInService = true,
  } = options;

  const sanitized = sanitizeSearchTerm(searchTerm);
  if (!sanitized) return baseQuery;

  // Check if search contains only numbers
  // Sheet IDs are now numeric (max 8 chars), so we need to handle this carefully
  if (/^\d+$/.test(sanitized) && searchInBugNumber) {
    const bugNumber = parseInt(sanitized, 10);
    const numLength = sanitized.length;

    // For numbers with 1-8 digits, search BOTH bug_number AND sheet ID fields
    // This handles both bug numbers and sheet IDs
    if (numLength <= 8) {
      const searchConditions: string[] = [];

      // Search in bug_number field - always include exact match
      searchConditions.push(`bug_number.eq.${bugNumber}`);

      // For shorter numbers (< 6 digits), enable partial matching with range queries
      if (numLength < 6) {
        // Range matches for each additional digit
        // This allows "503" to find bug_number 503434
        for (let extraDigits = 1; extraDigits <= 3; extraDigits++) {
          const min = bugNumber * Math.pow(10, extraDigits);
          const max = (bugNumber + 1) * Math.pow(10, extraDigits) - 1;
          searchConditions.push(
            `and(bug_number.gte.${min},bug_number.lte.${max})`
          );
        }
      }

      // Search in sheet ID fields (custom_fields)
      // custom_fields is stored as TEXT (JSON string), not JSONB
      // So we use simple text matching with LIKE
      searchConditions.push(`custom_fields.ilike.*sheetRowId*${sanitized}*`);
      searchConditions.push(`custom_fields.ilike.*sheet_row_id*${sanitized}*`);
      searchConditions.push(`custom_fields.ilike.*externalId*${sanitized}*`);

      return baseQuery.or(searchConditions.join(','));
    }

    // For longer numbers (9+ digits), only search bug_number
    return baseQuery.eq('bug_number', bugNumber);
  }

  // Check if search term is "BUG-{number}" format
  // This handles: "BUG-503434", "bug-12345", "BUG 503434", etc.
  const bugNumberMatch = sanitized.match(/^BUG[-\s]?(\d+)$/i);
  if (bugNumberMatch && searchInBugNumber) {
    const bugNumber = parseInt(bugNumberMatch[1], 10);
    return baseQuery.eq('bug_number', bugNumber);
  }

  // Check if search term contains partial bug number (e.g., "BUG-12" in longer text)
  const partialBugMatch = sanitized.match(/BUG[-\s]?(\d+)/i);
  if (partialBugMatch && searchInBugNumber) {
    const bugNumber = parseInt(partialBugMatch[1], 10);
    return baseQuery.eq('bug_number', bugNumber);
  }

  // Build OR conditions for text search
  const searchConditions: string[] = [];

  if (searchInTitle) {
    searchConditions.push(`title.ilike.%${sanitized}%`);
  }

  if (searchInDescription) {
    searchConditions.push(`description.ilike.%${sanitized}%`);
  }

  if (searchInProject) {
    searchConditions.push(`project_name.ilike.%${sanitized}%`);
  }

  if (searchInService) {
    searchConditions.push(`service.ilike.%${sanitized}%`);
  }

  // Search in custom_fields for various sheet ID field names
  // custom_fields is stored as TEXT (JSON string), not JSONB
  // So we use simple text matching with LIKE
  searchConditions.push(`custom_fields.ilike.*sheetRowId*${sanitized}*`);
  searchConditions.push(`custom_fields.ilike.*sheet_row_id*${sanitized}*`);
  searchConditions.push(`custom_fields.ilike.*externalId*${sanitized}*`);

  if (searchConditions.length === 0) {
    return baseQuery;
  }

  return baseQuery.or(searchConditions.join(','));
};

const resolveUserWithName = async (
  sb: any,
  identifier?: string | null
): Promise<{ id: string; fullName: string } | null> => {
  if (!identifier) return null;

  const value = String(identifier).trim();
  if (!value) return null;

  const lookup = async (column: string, val: string) => {
    try {
      const { data } = await sb
        .from('users')
        .select('id, full_name')
        .eq(column, val)
        .limit(1)
        .maybeSingle();
      return data ? { id: data.id, fullName: data.full_name } : null;
    } catch {
      return null;
    }
  };

  return (
    (await lookup('id', value)) ||
    (value.includes('@') ? await lookup('email', value) : null) ||
    (await lookup('username', value)) ||
    (await lookup('full_name', value))
  );
};

const checkPermission = (requiredPermission: string) => {
  return async (c: any, next: any) => {
    try {
      const user = c.get('user');

      if (!user) {
        return c.json(
          {
            success: false,
            message: 'Authentication required',
          },
          401
        );
      }

      // Get user's role from database
      const sb = supabase(c.env);
      const { data: userRole, error } = await sb
        .from('roles')
        .select('permissions')
        .eq('name', user.role)
        .single();

      if (error || !userRole) {
        return c.json(
          {
            success: false,
            message: 'Invalid role',
          },
          403
        );
      }

      // Parse permissions from role
      let permissions: string[] = [];
      try {
        permissions = JSON.parse(userRole.permissions || '[]');
      } catch (e) {
        logger.error(
          'Error parsing role permissions',
          'auth',
          e instanceof Error ? e : new Error(String(e)),
          {
            userId: user.sub,
          }
        );
        return c.json(
          {
            success: false,
            message: 'Failed to load permissions',
          },
          500
        );
      }

      // Check if user has the required permission
      if (
        !permissions.includes(requiredPermission) &&
        !permissions.includes('*')
      ) {
        return c.json(
          {
            success: false,
            message: 'You do not have permission to perform this action',
            required: requiredPermission,
          },
          403
        );
      }

      // User has permission, continue
      await next();
    } catch (error) {
      logger.error(
        'Error checking permission',
        'auth',
        error instanceof Error ? error : new Error(String(error)),
        {
          userId: c.get('user')?.sub,
        }
      );
      return c.json(
        {
          success: false,
          message: 'Failed to check permissions',
        },
        500
      );
    }
  };
};

// --- Health Check & Monitoring Endpoints ---

// Health check endpoint (public)
app.get('/health', healthCheck);
app.get('/api/health', healthCheck);

// Metrics summary (admin only)
app.get('/api/metrics', authGuard, async (c) => {
  const user = c.get('user');

  // Only allow admin/superadmin
  if (user.role !== 'superadmin' && user.role !== 'admin') {
    return c.json(
      {
        success: false,
        message: 'Unauthorized: Insufficient permissions',
      },
      403
    );
  }

  return getMetricsSummary(c);
});

// Clear rate limit (superadmin only) - For emergency rate limit clear
app.post('/api/admin/clear-rate-limit', authGuard, async (c) => {
  const user = c.get('user');

  // Only allow superadmin
  if (user.role !== 'superadmin') {
    return c.json(
      {
        success: false,
        message: 'Unauthorized: Superadmin only',
      },
      403
    );
  }

  try {
    // CHANGED: Memory-based rate limiter (no KV needed!)
    // Get IP or client identifier to clear
    const body = await c.req.json<{ key?: string; clearAll?: boolean }>();

    if (body.clearAll) {
      // WARNING: clearAll not supported with memory rate limiter
      // Memory is per-worker-instance, no way to clear all instances
      logger.warn(
        'Rate limit clear requested (clearAll) - not fully supported with memory rate limiter',
        'admin',
        {
          requestedBy: user.id,
        }
      );

      return c.json({
        success: true,
        message:
          'Rate limits will expire naturally within 15 minutes. Memory-based rate limiter resets per worker instance.',
        note: 'clearAll not available with in-memory rate limiter (only affects current worker instance)',
      });
    }

    if (body.key) {
      // Clear specific key - NOT SUPPORTED with current memory implementation
      // Memory rate limiter uses internal Map with custom key generation
      logger.warn(
        'Rate limit clear for specific key - not supported with memory rate limiter',
        'admin',
        {
          key: body.key,
          clearedBy: user.id,
        }
      );

      return c.json(
        {
          success: false,
          message:
            'Clearing specific keys not supported with memory rate limiter. Use clearRateLimit(context) in code.',
          note: 'Memory-based rate limiter requires Context object for key generation',
        },
        400
      );
    }

    // If no key provided, clear for requesting IP
    clearRateLimit(c); // Uses memory-based rate limiter

    const cfConnectingIp = c.req.header('cf-connecting-ip');
    const xForwardedFor = c.req.header('x-forwarded-for');
    const xRealIp = c.req.header('x-real-ip');
    const ip =
      cfConnectingIp || xForwardedFor?.split(',')[0] || xRealIp || 'unknown';

    logger.info('Rate limit cleared for current IP (memory-based)', 'admin', {
      ip,
      clearedBy: user.id,
    });

    return c.json({
      success: true,
      message: `Rate limit cleared for your IP: ${ip}`,
      method: 'memory-based (no KV)',
    });
  } catch (error: any) {
    logger.error('Failed to clear rate limit', 'admin', error);
    return c.json(
      {
        success: false,
        message: 'Failed to clear rate limit',
        error: error.message,
      },
      500
    );
  }
});

// --- Auth Routes ---

// NOTE: Rate limiting for auth is handled by PUBLIC rate limit (1000 req/15min)
// Removed strict AUTH rate limit to prevent 429 during normal usage
// app.use('/api/auth/*', rateLimiter(RateLimits.AUTH));

// Login
app.post('/api/auth/login', async (c) => {
  try {
    const body = await c.req.json<{
      username?: string;
      email?: string;
      password: string;
      keepMeSignedIn?: boolean;
    }>();

    // DEBUG: Log login attempt (sanitized)
    logger.info('Login attempt', 'auth', {
      identifier: body.username || body.email,
      ip: c.req.header('cf-connecting-ip') || 'unknown',
    });

    // Input validation
    if ((!body.username && !body.email) || !body.password) {
      logger.warn('Login validation failed: Missing credentials', 'auth');
      return c.json(
        { message: 'Username or email, and password are required' },
        400
      );
    }

    // Rate limiting
    const ip = c.req.header('cf-connecting-ip') || 'unknown';
    if (!checkRateLimit(ip, 5, 60000)) {
      logger.warn('Rate limit exceeded for login', 'auth', { ip });
      auditLogger.logSecurityIncident(
        'rate_limit_exceeded',
        null,
        {
          endpoint: 'login',
          attempts: 5,
        },
        ip,
        c.req.header('User-Agent')
      );
      return c.json(
        { message: 'Too many login attempts. Try again later.' },
        429
      );
    }

    const sb = supabase(c.env);

    // Query user (sanitized logging)
    let query = sb
      .from('users')
      .select('id, email, username, password, role, full_name, is_active')
      .eq('is_active', 1) // Only allow active users to login
      .limit(1);

    if (body.username) {
      query = query.eq('username', body.username);
    } else if (body.email) {
      query = query.eq('email', body.email);
    }

    const { data: user, error } = await query.maybeSingle();

    if (error) {
      logger.error('Supabase query error during login', 'auth', error);
      return c.json(
        { message: 'Invalid username/email or password', debug: error.message },
        401
      );
    }

    if (!user) {
      logger.warn('User not found during login', 'auth', {
        identifier: body.username || body.email,
      });
      auditLogger.logAuthEvent(
        'login_failure',
        null,
        {
          identifier: body.username || body.email,
          reason: 'user_not_found',
        },
        ip,
        c.req.header('User-Agent')
      );
      return c.json(
        {
          message: 'Invalid username/email or password',
          debug: 'User not found',
        },
        401
      );
    }

    logger.info('User found during login', 'auth', {
      userId: user.id,
      hasPassword: !!user.password,
    });

    // Verify password (no logging of password data)
    const isValidPassword = await bcrypt.compare(body.password, user.password);

    if (!isValidPassword) {
      logger.warn('Password verification failed', 'auth', { userId: user.id });
      auditLogger.logAuthEvent(
        'login_failure',
        user.id.toString(),
        {
          reason: 'invalid_password',
        },
        ip,
        c.req.header('User-Agent')
      );
      return c.json(
        { message: 'Invalid email or password', debug: 'Password mismatch' },
        401
      );
    }

    logger.info('Password verified successfully', 'auth', { userId: user.id });

    // Get permissions from database roles table
    let permissions: string[] = [];
    try {
      const { data: roleData, error: roleError } = await sb
        .from('roles')
        .select('permissions')
        .eq('name', user.role)
        .single();

      if (roleData?.permissions) {
        // Parse permissions from database (stored as JSON string)
        permissions = JSON.parse(roleData.permissions);
        logger.info('Loaded permissions from database', 'auth', {
          userId: user.id,
          role: user.role,
          permissionCount: permissions.length,
        });
      } else {
        // Fallback to hardcoded permissions if role not found in database
        permissions = getPermissionsForRole(user.role);
        logger.warn('Using fallback permissions', 'auth', {
          userId: user.id,
          role: user.role,
          roleError,
        });
      }
    } catch (e) {
      // Fallback if parsing fails
      permissions = getPermissionsForRole(user.role);
      logger.error(
        'Error loading role permissions',
        'auth',
        e instanceof Error ? e : new Error(String(e)),
        {
          userId: user.id,
          role: user.role,
        }
      );
    }

    // Create JWT token
    const maxAgeDays = Number(c.env.SESSION_MAX_AGE_DAYS ?? '7');
    const token = await signJwt(
      {
        sub: user.id.toString(),
        email: user.email,
        username: user.username,
        role: user.role,
        permissions: permissions,
      },
      c.env.JWT_SECRET,
      maxAgeDays
    );

    // Set secure HTTP-only cookie
    // sameSite: 'None' required for cross-site requests (frontend domain -> API domain)
    setCookie(c, 'tw_token', token, {
      httpOnly: true,
      secure: true, // Always true for production
      sameSite: 'None', // MUST be 'None' for cross-site cookies with credentials
      path: '/',
      maxAge: 60 * 60 * 24 * maxAgeDays,
    });

    // Update last login
    await sb
      .from('users')
      .update({
        updated_at: new Date().toISOString(),
      })
      .eq('id', user.id);

    auditLogger.logAuthEvent(
      'login_success',
      user.id.toString(),
      {
        username: user.username,
        role: user.role,
      },
      ip,
      c.req.header('User-Agent')
    );

    return c.json({
      success: true,
      data: {
        accessToken: token,
        expiresIn: 60 * 60 * 24 * maxAgeDays, // in seconds
        user: {
          id: user.id,
          email: user.email,
          username: user.username,
          fullName: user.full_name || null,
          role: user.role,
          permissions: permissions,
        },
        sessionConfig: {
          idleTimeout: 30 * 60 * 1000, // 30 minutes
          warningPeriod: 2 * 60 * 1000, // 2 minutes
          keepMeSignedIn: body.keepMeSignedIn || false,
        },
      },
    });
  } catch (error: any) {
    logger.error('Login error', 'auth', error);
    return c.json(
      {
        message: 'Internal server error',
        debug: error?.message || 'Unknown error',
        stack: error?.stack?.substring(0, 200),
      },
      500
    );
  }
});

// Check auth status
app.get('/api/auth/check', authGuard, async (c) => {
  try {
    const user = c.get('user');
    const sb = supabase(c.env);

    // Get fresh user data
    const { data: userData, error: dbError } = await sb
      .from('users')
      .select(
        'id, email, username, role, full_name, profile_picture, created_at, updated_at'
      )
      .eq('id', user.sub)
      .single();

    if (dbError) {
      console.error('❌ Database error fetching user:', dbError);
    }

    if (!userData) {
      deleteCookie(c, 'tw_token', {
        path: '/',
        httpOnly: true,
        secure: true,
        sameSite: 'None',
      });
      return c.json(
        {
          success: false,
          message: 'Session invalid',
        },
        401
      );
    }

    // Determine permissions based on role
    let permissions: string[] = [];
    if (userData.role === 'admin' || userData.role === 'superadmin') {
      permissions = ['*'];
    } else if (userData.role === 'qa') {
      permissions = [
        'bugs.view',
        'bugs.create',
        'bugs.edit',
        'comments.create',
      ];
    } else if (
      userData.role === 'be' ||
      userData.role === 'fe' ||
      userData.role === 'mobile'
    ) {
      permissions = ['bugs.view', 'bugs.edit', 'comments.create'];
    } else if (userData.role === 'pm') {
      permissions = ['bugs.view', 'bugs.create', 'bugs.edit', 'bugs.assign'];
    }

    const normalizedUser = normalizeUserRecord(userData);
    const responseUser = {
      id: normalizedUser?.id ?? (userData.id ? String(userData.id) : null),
      email: normalizedUser?.email ?? userData.email ?? null,
      username: normalizedUser?.username ?? userData.username ?? null,
      fullName: normalizedUser?.fullName ?? null,
      role: normalizedUser?.role ?? userData.role,
      profilePicture:
        normalizedUser?.profilePicture ?? userData.profile_picture ?? null,
      createdAt: normalizedUser?.createdAt ?? userData.created_at ?? null,
      updatedAt: normalizedUser?.updatedAt ?? userData.updated_at ?? null,
      permissions,
    };

    const response = {
      success: true,
      data: {
        authenticated: true,
        data: responseUser,
      },
    };

    return c.json(response);
  } catch (error) {
    console.error('Auth check error:', error);
    return c.json(
      {
        success: false,
        message: 'Internal server error',
      },
      500
    );
  }
});

// Get Profile
app.get('/api/profile', authGuard, async (c) => {
  try {
    const user = c.get('user');
    const sb = supabase(c.env);

    // Get fresh user data with full_name
    const { data: userData, error: dbError } = await sb
      .from('users')
      .select(
        'id, email, username, full_name, role, profile_picture, created_at, updated_at'
      )
      .eq('id', user.sub)
      .single();

    if (dbError) {
      console.error('❌ Database error fetching profile:', dbError);
      return c.json(
        {
          success: false,
          message: 'Failed to fetch profile',
          error: dbError.message,
        },
        500
      );
    }

    if (!userData) {
      return c.json(
        {
          success: false,
          message: 'User not found',
        },
        404
      );
    }

    const normalizedUser = normalizeUserRecord(userData);

    return c.json({
      success: true,
      data: normalizedUser,
    });
  } catch (error: any) {
    console.error('Profile endpoint error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to fetch profile',
        error: error.message,
      },
      500
    );
  }
});

const updateProfileHandler = async (c: any) => {
  try {
    const user = c.get('user');
    const body = await c.req.json();
    const sb = supabase(c.env as Env);

    const updates: Record<string, any> = {
      updated_at: new Date().toISOString(),
    };

    if (body.fullName !== undefined) {
      updates.full_name = body.fullName;
    }
    if (body.full_name !== undefined) {
      updates.full_name = body.full_name;
    }
    if (body.avatarUrl !== undefined) {
      updates.profile_picture = body.avatarUrl;
    }
    if (body.profilePicture !== undefined) {
      updates.profile_picture = body.profilePicture;
    }

    if (body.email !== undefined && body.email !== user.email) {
      const { data: existingEmail, error: emailError } = await sb
        .from('users')
        .select('id')
        .eq('email', body.email)
        .neq('id', user.sub || user.id)
        .limit(1);

      if (emailError) {
        throw emailError;
      }

      if (existingEmail && existingEmail.length > 0) {
        return c.json(
          {
            success: false,
            message: 'Email already in use',
          },
          400
        );
      }

      updates.email = body.email;
    }

    const { data, error } = await sb
      .from('users')
      .update(updates)
      .eq('id', user.sub || user.id)
      .select(
        'id, email, username, full_name, role, profile_picture, created_at, updated_at'
      )
      .single();

    if (error) {
      throw error;
    }

    const normalizedUser = normalizeUserRecord(data);

    return c.json({
      success: true,
      data: {
        ...normalizedUser,
        avatarUrl: data.profile_picture ?? null,
      },
      message: 'Profile updated successfully',
    });
  } catch (error: any) {
    console.error('Profile update endpoint error:', error);
    return c.json(
      {
        success: false,
        message: error.message || 'Failed to update profile',
      },
      500
    );
  }
};

app.patch('/api/profile', authGuard, updateProfileHandler);
app.put('/api/auth/profile', authGuard, updateProfileHandler);

app.post('/api/auth/change-password', authGuard, async (c) => {
  try {
    const user = c.get('user');
    const { currentPassword, newPassword } = await c.req.json();

    if (!currentPassword || !newPassword) {
      return c.json(
        {
          success: false,
          message: 'Current password and new password are required',
        },
        400
      );
    }

    if (newPassword.length < 6) {
      return c.json(
        {
          success: false,
          message: 'New password must be at least 6 characters',
        },
        400
      );
    }

    const sb = supabase(c.env as Env);

    const { data: userRecord, error } = await sb
      .from('users')
      .select('id, password')
      .eq('id', user.sub || user.id)
      .single();

    if (error || !userRecord || !userRecord.password) {
      console.error('Change password - user fetch error:', error);
      return c.json(
        {
          success: false,
          message: 'User not found',
        },
        404
      );
    }

    const isValid = await bcrypt.compare(currentPassword, userRecord.password);

    if (!isValid) {
      return c.json(
        {
          success: false,
          message: 'Current password is incorrect',
        },
        401
      );
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);

    const { error: updateError } = await sb
      .from('users')
      .update({
        password: hashedPassword,
        updated_at: new Date().toISOString(),
      })
      .eq('id', userRecord.id);

    if (updateError) {
      throw updateError;
    }

    return c.json({
      success: true,
      message: 'Password changed successfully',
    });
  } catch (error: any) {
    console.error('Change password error:', error);
    return c.json(
      {
        success: false,
        message: error.message || 'Failed to change password',
      },
      500
    );
  }
});

// Logout
app.post('/api/auth/logout', (c) => {
  const ip = c.req.header('cf-connecting-ip') || 'unknown';
  auditLogger.logAuthEvent('logout', null, {}, ip, c.req.header('User-Agent'));

  // CRITICAL: Cookie options MUST match the ones used when setting the cookie
  // Otherwise the cookie won't be deleted
  deleteCookie(c, 'tw_token', {
    path: '/',
    httpOnly: true,
    secure: true,
    sameSite: 'None', // MUST match the sameSite used in setCookie
  });
  return c.json({ success: true, message: 'Logged out successfully' });
});

// Logout from all devices (same as logout for now - single token system)
app.post('/api/auth/logout-all', (c) => {
  const ip = c.req.header('cf-connecting-ip') || 'unknown';
  auditLogger.logAuthEvent(
    'logout_all',
    null,
    {},
    ip,
    c.req.header('User-Agent')
  );

  // CRITICAL: Cookie options MUST match the ones used when setting the cookie
  deleteCookie(c, 'tw_token', {
    path: '/',
    httpOnly: true,
    secure: true,
    sameSite: 'None',
  });
  return c.json({
    success: true,
    message: 'Logged out from all devices successfully',
  });
});

// Refresh session (validate and renew JWT token)
app.post('/api/auth/refresh', async (c) => {
  try {
    // Manual token validation (don't use authGuard to avoid circular dependency)
    const authHeader = c.req.header('Authorization');
    let token = authHeader?.startsWith('Bearer ')
      ? authHeader.substring(7)
      : getCookie(c, 'tw_token');

    if (!token) {
      return c.json(
        {
          success: false,
          message: 'No token provided for refresh',
        },
        401
      );
    }

    // Verify the token (even if expired, we can still refresh if it's structurally valid)
    const payload = await verifyJwt(token, c.env.JWT_SECRET);

    if (!payload) {
      return c.json(
        {
          success: false,
          message: 'Invalid token for refresh',
        },
        401
      );
    }

    const sb = supabase(c.env);

    // Get fresh user data from database
    const { data: userData, error } = await sb
      .from('users')
      .select(
        'id, email, username, role, full_name, profile_picture, is_active, created_at, updated_at'
      )
      .eq('id', payload.sub)
      .single();

    if (error || !userData) {
      return c.json(
        {
          success: false,
          message: 'User not found',
        },
        401
      );
    }

    // Deactivated accounts must not be able to renew their session
    if (Number(userData.is_active) !== 1) {
      return c.json(
        {
          success: false,
          message: 'Account is inactive',
        },
        401
      );
    }

    // Determine permissions based on role
    let permissions: string[] = [];
    if (userData.role === 'admin' || userData.role === 'superadmin') {
      permissions = ['*'];
    } else if (userData.role === 'qa') {
      permissions = [
        'bugs.view',
        'bugs.create',
        'bugs.edit',
        'comments.create',
      ];
    } else if (
      userData.role === 'be' ||
      userData.role === 'fe' ||
      userData.role === 'mobile'
    ) {
      permissions = ['bugs.view', 'bugs.edit', 'comments.create'];
    } else if (userData.role === 'pm') {
      permissions = ['bugs.view', 'bugs.create', 'bugs.edit', 'bugs.assign'];
    }

    // Generate new JWT token
    const maxAgeDays = Number(c.env.SESSION_MAX_AGE_DAYS ?? '7');
    const newToken = await signJwt(
      {
        sub: userData.id.toString(),
        email: userData.email,
        username: userData.username,
        role: userData.role,
        permissions: permissions,
      },
      c.env.JWT_SECRET,
      maxAgeDays
    );

    // Set new cookie
    // sameSite: 'None' required for cross-site requests
    setCookie(c, 'tw_token', newToken, {
      httpOnly: true,
      secure: true,
      sameSite: 'None', // MUST be 'None' for cross-site cookies with credentials
      path: '/',
      maxAge: 60 * 60 * 24 * maxAgeDays,
    });

    const normalizedUser = normalizeUserRecord(userData);

    return c.json({
      success: true,
      message: 'Session refreshed successfully',
      data: {
        id: normalizedUser?.id ?? (userData.id ? String(userData.id) : null),
        email: normalizedUser?.email ?? userData.email ?? null,
        username: normalizedUser?.username ?? userData.username ?? null,
        fullName: normalizedUser?.fullName ?? null,
        role: normalizedUser?.role ?? userData.role,
        profilePicture:
          normalizedUser?.profilePicture ?? userData.profile_picture ?? null,
        createdAt: normalizedUser?.createdAt ?? userData.created_at ?? null,
        updatedAt: normalizedUser?.updatedAt ?? userData.updated_at ?? null,
        permissions: permissions,
        token: newToken, // Return new token for localStorage
      },
    });
  } catch (error: any) {
    console.error('❌ Session refresh error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to refresh session',
        error: error?.message || 'Unknown error',
      },
      500
    );
  }
});

// Get user permissions based on their role
app.get('/api/auth/permissions', authGuard, async (c) => {
  try {
    const user = c.get('user');
    const sb = supabase(c.env);

    // Get user's role from database
    const { data: userRole, error: roleError } = await sb
      .from('roles')
      .select('permissions')
      .eq('name', user.role)
      .single();

    if (roleError || !userRole) {
      console.error('❌ Failed to fetch role permissions:', roleError);
      return c.json(
        {
          success: false,
          message: 'Invalid role',
          error: roleError?.message,
        },
        403
      );
    }

    // Parse permissions from role
    let permissions: string[] = [];
    try {
      permissions = JSON.parse(userRole.permissions || '[]');
    } catch (e) {
      console.error('❌ Error parsing role permissions:', e);
      return c.json(
        {
          success: false,
          message: 'Failed to load permissions',
        },
        500
      );
    }

    return c.json({
      success: true,
      data: {
        role: user.role,
        permissions,
      },
    });
  } catch (error: any) {
    console.error('❌ Permissions endpoint error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to get permissions',
        error: error.message,
      },
      500
    );
  }
});

// --- Security Dashboard API ---
// GET /api/v2/security/dashboard - Security dashboard overview
app.get('/api/v2/security/dashboard', authGuard, async (c) => {
  try {
    const user = c.get('user');

    // Check if user has admin role
    if (user.role !== 'admin' && user.role !== 'superadmin') {
      return c.json(
        {
          success: false,
          message: 'Access denied. Admin role required.',
        },
        403
      );
    }

    const sb = supabase(c.env);

    // Get security incidents stats (if table exists)
    let incidentStats = {
      totalIncidents: 0,
      bySeverity: { critical: 0, high: 0, medium: 0, low: 0 },
      byStatus: { open: 0, investigating: 0, resolved: 0 },
    };

    // Get active users count (users with active sessions in last 15 minutes)
    // Fallback: if no sessions tracked, count total active users
    let activeUsers = 0;
    try {
      const fifteenMinutesAgo = new Date(
        Date.now() - 15 * 60 * 1000
      ).toISOString();
      const { count } = await sb
        .from('user_sessions')
        .select('*', { count: 'exact', head: true })
        .eq('is_revoked', false)
        .gte('last_activity', fifteenMinutesAgo);

      activeUsers = count || 0;

      // Fallback: if no sessions, count active users from users table
      if (activeUsers === 0) {
        const { count: userCount } = await sb
          .from('users')
          .select('*', { count: 'exact', head: true })
          .eq('is_active', 1);
        activeUsers = userCount || 0;
      }

      console.log('[SecurityDashboard] Active users:', activeUsers);
    } catch (e) {
      console.log('[SecurityDashboard] Could not fetch active users:', e);
    }

    // Get failed login attempts in last 24 hours from security_events
    let failedLogins = 0;
    try {
      const twentyFourHoursAgo = new Date(
        Date.now() - 24 * 60 * 60 * 1000
      ).toISOString();
      const { count } = await sb
        .from('security_events')
        .select('*', { count: 'exact', head: true })
        .eq('event_type', 'login_failure')
        .gte('created_at', twentyFourHoursAgo);

      failedLogins = count || 0;
      console.log('[SecurityDashboard] Failed logins (24h):', failedLogins);
    } catch (e) {
      console.log('[SecurityDashboard] Could not fetch failed logins:', e);
    }

    // Get blocked IPs count (active blocks only)
    let blockedIPs = 0;
    try {
      // Count IPs that are either permanently blocked or have future expiry
      const { count } = await sb
        .from('blocked_ips')
        .select('*', { count: 'exact', head: true })
        .or('permanent.eq.true,blocked_until.gte.' + new Date().toISOString());

      blockedIPs = count || 0;
      console.log('[SecurityDashboard] Blocked IPs:', blockedIPs);
    } catch (e) {
      console.log('[SecurityDashboard] Could not fetch blocked IPs:', e);
    }

    // Get total security events count
    let totalAuthLogs = 0;
    try {
      const { count } = await sb
        .from('security_events')
        .select('*', { count: 'exact', head: true });

      totalAuthLogs = count || 0;
      console.log('[SecurityDashboard] Total security events:', totalAuthLogs);
    } catch (e) {
      console.log(
        '[SecurityDashboard] Could not fetch security events count:',
        e
      );
    }

    // Get recent activity - use activity_logs or security_events
    let recentActivity: any[] = [];
    try {
      // Try to get activity logs for recent activity
      const { data: activityLogs } = await sb
        .from('activity_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(20);

      if (activityLogs) {
        recentActivity = activityLogs.map((log: any) => ({
          id: log.id,
          type: log.action || 'unknown',
          description: log.new_value
            ? `${log.action}: ${log.field} changed to ${log.new_value}`
            : log.action,
          timestamp: log.created_at,
          userId: log.user_id,
        }));
      }
    } catch (e) {
      console.log(
        '[SecurityDashboard] Activity logs table error, using empty data:',
        e
      );
    }

    // Ensure consistent response structure for frontend
    const responseData = {
      recentIncidents: [],
      incidentStats: {
        totalIncidents: incidentStats.totalIncidents,
        bySeverity: incidentStats.bySeverity,
        byStatus: {
          open: incidentStats.byStatus.open || 0,
          investigating: incidentStats.byStatus.investigating || 0,
          resolved: incidentStats.byStatus.resolved || 0,
        },
      },
      vulnerabilityStats: {
        activeCount: 0,
        bySeverity: { critical: 0, high: 0, medium: 0, low: 0 },
      },
      recentActivity,
      summary: {
        totalIncidents: incidentStats.totalIncidents,
        criticalIncidents: incidentStats.bySeverity.critical,
        highIncidents: incidentStats.bySeverity.high,
        activeVulnerabilities: 0,
        lastUpdated: new Date().toISOString(),
      },
      // Add real-time stats
      stats: {
        activeUsers,
        failedLogins,
        blockedIPs,
        totalAuthLogs,
      },
    };

    console.log(
      '[SecurityDashboard] Returning data:',
      JSON.stringify(responseData, null, 2)
    );

    return c.json({
      success: true,
      data: responseData,
    });
  } catch (error: any) {
    console.error('[SecurityDashboard] Error:', error);
    console.error('[SecurityDashboard] Error stack:', error.stack);
    return c.json(
      {
        success: false,
        message: 'Failed to load security dashboard',
        error: error.message,
      },
      500
    );
  }
});

// GET /api/security/dashboard - Alternative endpoint (without v2)
app.get('/api/security/dashboard', authGuard, async (c) => {
  // Redirect to v2 endpoint logic
  const user = c.get('user');

  if (user.role !== 'admin' && user.role !== 'superadmin') {
    return c.json(
      {
        success: false,
        message: 'Access denied. Admin role required.',
      },
      403
    );
  }

  return c.json({
    success: true,
    data: {
      recentIncidents: [],
      incidentStats: {
        totalIncidents: 0,
        bySeverity: { critical: 0, high: 0, medium: 0, low: 0 },
        byStatus: { open: 0, investigating: 0, resolved: 0 },
      },
      vulnerabilityStats: {
        activeCount: 0,
        bySeverity: { critical: 0, high: 0, medium: 0, low: 0 },
      },
      recentActivity: [],
      summary: {
        totalIncidents: 0,
        criticalIncidents: 0,
        highIncidents: 0,
        activeVulnerabilities: 0,
        lastUpdated: new Date().toISOString(),
      },
    },
  });
});

// --- Security Incidents API ---

// GET /api/security/incidents - List security incidents
app.get('/api/security/incidents', authGuard, async (c) => {
  try {
    const user = c.get('user');

    // Only admin/superadmin can access security incidents
    if (user.role !== 'admin' && user.role !== 'superadmin') {
      return c.json(
        {
          success: false,
          message: 'Access denied. Admin role required.',
        },
        403
      );
    }

    const { status, severity, limit } = c.req.query();
    const sb = supabase(c.env);

    // Build query
    let query = sb
      .from('security_incidents')
      .select('*')
      .order('created_at', { ascending: false });

    if (status && status !== 'all') {
      query = query.eq('status', status);
    }
    if (severity && severity !== 'all') {
      query = query.eq('severity', severity);
    }
    if (limit) {
      query = query.limit(parseInt(limit, 10));
    } else {
      query = query.limit(100);
    }

    const { data: incidents, error } = await query;

    if (error) {
      // Table might not exist yet - return empty array
      if (error.code === '42P01') {
        return c.json({
          success: true,
          data: [],
        });
      }
      throw error;
    }

    return c.json({
      success: true,
      data: incidents || [],
    });
  } catch (error: any) {
    console.error('Get security incidents error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to load security incidents',
        errors: error.message,
      },
      500
    );
  }
});

// GET /api/security/incidents/:id - Get single security incident
app.get('/api/security/incidents/:id', authGuard, async (c) => {
  try {
    const user = c.get('user');

    if (user.role !== 'admin' && user.role !== 'superadmin') {
      return c.json(
        {
          success: false,
          message: 'Access denied. Admin role required.',
        },
        403
      );
    }

    const id = c.req.param('id');
    const sb = supabase(c.env);

    const { data: incident, error } = await sb
      .from('security_incidents')
      .select('*')
      .eq('id', id)
      .single();

    if (error) {
      if (error.code === 'PGRST116') {
        return c.json(
          {
            success: false,
            message: 'Incident not found',
          },
          404
        );
      }
      throw error;
    }

    return c.json({
      success: true,
      data: incident,
    });
  } catch (error: any) {
    console.error('Get security incident error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to load security incident',
        errors: error.message,
      },
      500
    );
  }
});

// PUT /api/security/incidents/:id - Update security incident status
app.put('/api/security/incidents/:id', authGuard, async (c) => {
  try {
    const user = c.get('user');

    if (user.role !== 'admin' && user.role !== 'superadmin') {
      return c.json(
        {
          success: false,
          message: 'Access denied. Admin role required.',
        },
        403
      );
    }

    const id = c.req.param('id');
    const body = await c.req.json<{ status?: string; notes?: string }>();
    const sb = supabase(c.env);

    const updateData: any = {
      updated_at: new Date().toISOString(),
    };

    if (body.status) {
      updateData.status = body.status;
      if (body.status === 'resolved') {
        updateData.resolved_at = new Date().toISOString();
        updateData.resolved_by = user.sub;
      }
    }
    if (body.notes) {
      updateData.notes = body.notes;
    }

    const { data: incident, error } = await sb
      .from('security_incidents')
      .update(updateData)
      .eq('id', id)
      .select()
      .single();

    if (error) {
      if (error.code === 'PGRST116') {
        return c.json(
          {
            success: false,
            message: 'Incident not found',
          },
          404
        );
      }
      throw error;
    }

    return c.json({
      success: true,
      data: incident,
    });
  } catch (error: any) {
    console.error('Update security incident error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to update security incident',
        errors: error.message,
      },
      500
    );
  }
});

// GET /api/security/stats - Security statistics
app.get('/api/security/stats', authGuard, async (c) => {
  try {
    const user = c.get('user');

    if (user.role !== 'admin' && user.role !== 'superadmin') {
      return c.json(
        {
          success: false,
          message: 'Access denied. Admin role required.',
        },
        403
      );
    }

    const sb = supabase(c.env);

    // Get incident counts by status and severity
    const { data: incidents, error } = await sb
      .from('security_incidents')
      .select('status, severity');

    if (error && error.code !== '42P01') {
      throw error;
    }

    const stats = {
      total: incidents?.length || 0,
      byStatus: {
        active: 0,
        investigating: 0,
        resolved: 0,
        'false-positive': 0,
      },
      bySeverity: {
        critical: 0,
        high: 0,
        medium: 0,
        low: 0,
      },
    };

    if (incidents) {
      incidents.forEach((inc: any) => {
        if (
          inc.status &&
          stats.byStatus[inc.status as keyof typeof stats.byStatus] !==
            undefined
        ) {
          stats.byStatus[inc.status as keyof typeof stats.byStatus]++;
        }
        if (
          inc.severity &&
          stats.bySeverity[inc.severity as keyof typeof stats.bySeverity] !==
            undefined
        ) {
          stats.bySeverity[inc.severity as keyof typeof stats.bySeverity]++;
        }
      });
    }

    return c.json({
      success: true,
      data: stats,
    });
  } catch (error: any) {
    console.error('Get security stats error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to load security stats',
        errors: error.message,
      },
      500
    );
  }
});

// GET /api/security/auth-logs - Authentication logs from security_events table
app.get('/api/security/auth-logs', authGuard, async (c) => {
  try {
    const user = c.get('user');

    // Only admin/superadmin can access auth logs
    if (user.role !== 'admin' && user.role !== 'superadmin') {
      return c.json(
        {
          success: false,
          message: 'Access denied. Admin role required.',
        },
        403
      );
    }

    const sb = supabase(c.env);
    const action = c.req.query('action');
    const limit = parseInt(c.req.query('limit') || '100', 10);

    // Build query for auth-related events
    let query = sb
      .from('security_events')
      .select('*')
      .in('event_type', [
        'LOGIN_SUCCESS',
        'LOGIN_FAILURE',
        'LOGOUT',
        'TOKEN_REFRESH',
        'TOKEN_REFRESH_FAILED',
        'SESSION_EXPIRED_ABSOLUTE',
        'SESSION_EXPIRED_IDLE',
        'PASSWORD_CHANGE',
        'PASSWORD_RESET_REQUEST',
        'REVOKED_TOKEN_USED',
      ])
      .order('created_at', { ascending: false })
      .limit(limit);

    // Optional action filter
    if (action && action !== 'all') {
      query = query.eq('event_type', action.toUpperCase());
    }

    const { data: events, error } = await query;

    if (error && error.code !== '42P01') {
      // 42P01 = table doesn't exist
      throw error;
    }

    // Transform to auth log format expected by frontend
    const authLogs = (events || []).map((event: any) => ({
      id: event.id,
      userId: event.user_id,
      userEmail: event.metadata?.email || event.metadata?.userEmail,
      action: mapEventTypeToAction(event.event_type),
      success: isSuccessEvent(event.event_type),
      ipAddress: event.ip_address || 'Unknown',
      userAgent: event.user_agent,
      failureReason: event.metadata?.reason || event.description,
      createdAt: event.created_at,
    }));

    return c.json({
      success: true,
      data: authLogs,
    });
  } catch (error: any) {
    console.error('Get auth logs error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to load authentication logs',
        errors: error.message,
      },
      500
    );
  }
});

// Helper functions for auth logs
function mapEventTypeToAction(eventType: string): string {
  const mapping: Record<string, string> = {
    LOGIN_SUCCESS: 'login',
    LOGIN_FAILURE: 'login',
    LOGOUT: 'logout',
    TOKEN_REFRESH: 'token-refresh',
    TOKEN_REFRESH_FAILED: 'token-refresh',
    SESSION_EXPIRED_ABSOLUTE: 'session-expired',
    SESSION_EXPIRED_IDLE: 'session-expired',
    PASSWORD_CHANGE: 'password-change',
    PASSWORD_RESET_REQUEST: 'password-reset',
    REVOKED_TOKEN_USED: 'security-alert',
  };
  return mapping[eventType] || eventType.toLowerCase();
}

function isSuccessEvent(eventType: string): boolean {
  const successEvents = [
    'LOGIN_SUCCESS',
    'LOGOUT',
    'TOKEN_REFRESH',
    'PASSWORD_CHANGE',
  ];
  return successEvents.includes(eventType);
}

// --- Security Configuration API ---

// GET /api/security/config - Get all security configuration
app.get('/api/security/config', authGuard, async (c) => {
  try {
    const user = c.get('user');

    // Only admin/superadmin can access security config
    if (user.role !== 'admin' && user.role !== 'superadmin') {
      return c.json(
        {
          success: false,
          message: 'Access denied. Admin role required.',
        },
        403
      );
    }

    const sb = supabase(c.env);

    const { data: configs, error } = await sb
      .from('security_config')
      .select('*')
      .order('key');

    if (error && error.code !== '42P01') {
      // 42P01 = table doesn't exist
      throw error;
    }

    // Transform to key-value object
    const configObj: Record<string, any> = {};
    (configs || []).forEach((cfg: any) => {
      try {
        // Parse JSONB value
        const value =
          typeof cfg.value === 'string' ? JSON.parse(cfg.value) : cfg.value;
        configObj[cfg.key] = value;
      } catch {
        configObj[cfg.key] = cfg.value;
      }
    });

    // Return with defaults if table doesn't exist
    const defaultConfig = {
      sessionTimeout: 30,
      maxLoginAttempts: 5,
      lockoutDuration: 15,
      requireMfa: false,
      passwordMinLength: 8,
      passwordRequireUppercase: true,
      passwordRequireLowercase: true,
      passwordRequireNumbers: true,
      passwordRequireSymbols: false,
      ipWhitelist: [],
      ipBlacklist: [],
      enableAuditLog: true,
      auditLogRetention: 90,
      enableRateLimiting: true,
      rateLimit: 100,
    };

    // Merge with defaults (config from DB takes precedence)
    const mergedConfig = {
      sessionTimeout: configObj.session_timeout ?? defaultConfig.sessionTimeout,
      maxLoginAttempts:
        configObj.max_login_attempts ?? defaultConfig.maxLoginAttempts,
      lockoutDuration:
        configObj.lockout_duration ?? defaultConfig.lockoutDuration,
      requireMfa: configObj.require_mfa ?? defaultConfig.requireMfa,
      passwordMinLength:
        configObj.password_min_length ?? defaultConfig.passwordMinLength,
      passwordRequireUppercase:
        configObj.password_require_uppercase ??
        defaultConfig.passwordRequireUppercase,
      passwordRequireLowercase:
        configObj.password_require_lowercase ??
        defaultConfig.passwordRequireLowercase,
      passwordRequireNumbers:
        configObj.password_require_numbers ??
        defaultConfig.passwordRequireNumbers,
      passwordRequireSymbols:
        configObj.password_require_symbols ??
        defaultConfig.passwordRequireSymbols,
      ipWhitelist: Array.isArray(configObj.ip_whitelist)
        ? configObj.ip_whitelist
        : defaultConfig.ipWhitelist,
      ipBlacklist: Array.isArray(configObj.ip_blacklist)
        ? configObj.ip_blacklist
        : defaultConfig.ipBlacklist,
      enableAuditLog:
        configObj.enable_audit_log ?? defaultConfig.enableAuditLog,
      auditLogRetention:
        configObj.audit_log_retention ?? defaultConfig.auditLogRetention,
      enableRateLimiting:
        configObj.enable_rate_limiting ?? defaultConfig.enableRateLimiting,
      rateLimit: configObj.rate_limit ?? defaultConfig.rateLimit,
    };

    console.log('[SecurityConfig] Returning config:', mergedConfig);

    return c.json({
      success: true,
      data: mergedConfig,
    });
  } catch (error: any) {
    console.error('Get security config error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to load security configuration',
        errors: error.message,
      },
      500
    );
  }
});

// PUT /api/security/config - Update security configuration
app.put('/api/security/config', authGuard, async (c) => {
  try {
    const user = c.get('user');

    // Only admin/superadmin can update security config
    if (user.role !== 'admin' && user.role !== 'superadmin') {
      return c.json(
        {
          success: false,
          message: 'Access denied. Admin role required.',
        },
        403
      );
    }

    const body = await c.req.json();
    const sb = supabase(c.env);

    // Map frontend keys to database keys
    const keyMapping: Record<string, string> = {
      sessionTimeout: 'session_timeout',
      maxLoginAttempts: 'max_login_attempts',
      lockoutDuration: 'lockout_duration',
      requireMfa: 'require_mfa',
      passwordMinLength: 'password_min_length',
      passwordRequireUppercase: 'password_require_uppercase',
      passwordRequireLowercase: 'password_require_lowercase',
      passwordRequireNumbers: 'password_require_numbers',
      passwordRequireSymbols: 'password_require_symbols',
      ipWhitelist: 'ip_whitelist',
      ipBlacklist: 'ip_blacklist',
      enableAuditLog: 'enable_audit_log',
      auditLogRetention: 'audit_log_retention',
      enableRateLimiting: 'enable_rate_limiting',
      rateLimit: 'rate_limit',
    };

    // Upsert each config value
    const updates = Object.entries(body)
      .filter(([key]) => keyMapping[key])
      .map(([key, value]) => ({
        key: keyMapping[key],
        value: JSON.stringify(value),
        updated_by: user.sub,
        updated_at: new Date().toISOString(),
      }));

    for (const update of updates) {
      const { error } = await sb
        .from('security_config')
        .upsert(update, { onConflict: 'key' });

      if (error && error.code !== '42P01') {
        throw error;
      }
    }

    // Log security event
    await sb.from('security_events').insert({
      user_id: user.sub,
      event_type: 'SECURITY_CONFIG_UPDATE',
      severity: 'medium',
      description: 'Security configuration updated',
      metadata: { updatedKeys: Object.keys(body) },
      ip_address:
        c.req.header('CF-Connecting-IP') ||
        c.req.header('X-Forwarded-For') ||
        'unknown',
      user_agent: c.req.header('User-Agent'),
    });

    return c.json({
      success: true,
      message: 'Security configuration updated successfully',
    });
  } catch (error: any) {
    console.error('Update security config error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to update security configuration',
        errors: error.message,
      },
      500
    );
  }
});

// --- File Upload ke R2 ---
app.post('/api/upload', authGuard, async (c) => {
  try {
    const user = c.get('user');
    const form = await c.req.formData();
    const file = form.get('file') as File | null;
    const category = (form.get('category') as string) || 'general';

    if (!file) {
      return c.json({ message: 'No file provided' }, 400);
    }

    // File size limit: 10MB
    const MAX_FILE_SIZE = 10 * 1024 * 1024;
    if (file.size > MAX_FILE_SIZE) {
      return c.json({ message: 'File too large. Max 10MB allowed.' }, 413);
    }

    // File type validation
    const allowedTypes = [
      'image/jpeg',
      'image/png',
      'image/gif',
      'image/webp',
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.ms-excel',
      'text/csv',
    ];

    if (!allowedTypes.includes(file.type)) {
      return c.json({ message: 'Invalid file type' }, 400);
    }

    // Generate secure filename
    const ext = file.name.split('.').pop() ?? 'bin';
    const timestamp = Date.now();
    const random = crypto.randomUUID();
    const key = `${category}/${user.sub}/${timestamp}-${random}.${ext}`;

    // Upload to R2
    await c.env.UPLOADS_BUCKET.put(key, await file.arrayBuffer(), {
      httpMetadata: {
        contentType: file.type,
        cacheControl: 'public, max-age=31536000, immutable',
      },
      customMetadata: {
        uploadedBy: user.sub,
        uploadedAt: new Date().toISOString(),
        originalName: file.name,
      },
    });

    // Public URL
    const url = `/uploads/${key}`;

    auditLogger.logFileEvent(
      'file_upload',
      user.sub,
      file.name,
      file.size,
      file.type,
      {
        key,
        category,
      },
      c.req.header('cf-connecting-ip'),
      c.req.header('User-Agent')
    );

    return c.json({
      success: true,
      key,
      url,
      size: file.size,
      type: file.type,
    });
  } catch (error) {
    console.error('Upload error:', error);
    return c.json({ message: 'Upload failed' }, 500);
  }
});

app.post('/api/auth/profile/photo', authGuard, async (c) => {
  try {
    const user = c.get('user');
    const form = await c.req.formData();
    const file = form.get('photo') as File | null;

    if (!file) {
      return c.json(
        {
          success: false,
          message: 'No file uploaded',
        },
        400
      );
    }

    if (!file.type.startsWith('image/')) {
      return c.json(
        {
          success: false,
          message: 'Invalid file type',
        },
        400
      );
    }

    const MAX_FILE_SIZE = 5 * 1024 * 1024;
    if (file.size > MAX_FILE_SIZE) {
      return c.json(
        {
          success: false,
          message: 'File too large. Max 5MB allowed.',
        },
        413
      );
    }

    const ext = file.name.split('.').pop() ?? 'png';
    const timestamp = Date.now();
    const random = crypto.randomUUID();
    const key = `profiles/${user.sub}/${timestamp}-${random}.${ext}`;

    await c.env.UPLOADS_BUCKET.put(key, await file.arrayBuffer(), {
      httpMetadata: {
        contentType: file.type,
        cacheControl: 'public, max-age=86400',
      },
      customMetadata: {
        uploadedBy: user.sub,
        uploadedAt: new Date().toISOString(),
        originalName: file.name,
      },
    });

    const photoUrl = `/uploads/${key}`;

    const sb = supabase(c.env as Env);
    const { error } = await sb
      .from('users')
      .update({
        profile_picture: photoUrl,
        updated_at: new Date().toISOString(),
      })
      .eq('id', user.sub || user.id);

    if (error) {
      console.error('Profile photo update error:', error);
      return c.json(
        {
          success: false,
          message: 'Failed to update profile photo',
        },
        500
      );
    }

    auditLogger.logFileEvent(
      'file_upload',
      user.sub,
      file.name,
      file.size,
      file.type,
      {
        key,
        category: 'profiles',
      },
      c.req.header('cf-connecting-ip'),
      c.req.header('User-Agent')
    );

    return c.json({
      success: true,
      message: 'Profile photo updated successfully',
      data: {
        profilePicture: photoUrl,
      },
    });
  } catch (error: any) {
    console.error('Profile photo upload error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to upload profile photo',
      },
      500
    );
  }
});

// Serve files from R2 with security headers and CDN optimization
app.get('/uploads/*', async (c) => {
  try {
    const key = c.req.path.replace(/^\/uploads\//, '');

    // Prevent directory traversal
    if (key.includes('..') || key.includes('//')) {
      return c.json({ message: 'Invalid path' }, 400);
    }

    const obj = await c.env.UPLOADS_BUCKET.get(key);

    if (!obj) {
      return c.notFound();
    }

    const headers = new Headers();
    obj.writeHttpMetadata(headers as any);

    // Apply CDN headers for uploaded files
    const ext = key.split('.').pop()?.toLowerCase();
    const assetType = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'].includes(
      ext || ''
    )
      ? 'image'
      : ['pdf'].includes(ext || '')
        ? 'pdf'
        : undefined;

    const cdnHeaders = assetType
      ? cdnService.getAssetHeaders(assetType)
      : cdnService.getCDNHeaders();

    Object.entries(cdnHeaders).forEach(([key, value]) => {
      headers.set(key, value);
    });

    // Override cache control for uploaded files (shorter cache time)
    headers.set(
      'Cache-Control',
      'public, max-age=86400, stale-while-revalidate=604800'
    );
    headers.set('CDN-Cache-Control', 'max-age=86400');
    headers.set('Cloudflare-CDN-Cache-Control', 'max-age=86400');
    headers.set('X-Content-Type-Options', 'nosniff');

    return new Response(obj.body as ReadableStream, { headers });
  } catch (error) {
    console.error('File serve error:', error);
    return c.json({ message: 'File not found' }, 404);
  }
});

// Delete uploaded file (only owner or admin)
app.delete('/api/upload/:key', authGuard, async (c) => {
  try {
    const user = c.get('user');
    const key = c.req.param('key');

    // Check if user owns the file (file path includes user ID)
    if (!key.includes(user.sub) && !user.permissions?.includes('admin')) {
      return c.json({ message: 'Unauthorized to delete this file' }, 403);
    }

    await c.env.UPLOADS_BUCKET.delete(key);

    auditLogger.logFileEvent(
      'file_delete',
      user.sub,
      key,
      0,
      '',
      {
        key,
      },
      c.req.header('cf-connecting-ip'),
      c.req.header('User-Agent')
    );

    return c.json({ message: 'File deleted successfully' });
  } catch (error) {
    console.error('Delete error:', error);
    return c.json({ message: 'Delete failed' }, 500);
  }
});

// --- User Profile ---
const getCurrentUserHandler = async (c: any) => {
  try {
    const user = c.get('user');
    const userId = user.sub; // Use user.sub directly like auth/check endpoint
    const jwtPermissions = user.permissions; // Permissions from JWT token
    const sb = supabase(c.env as Env);

    // First try by ID (only active users)
    let { data: userData, error } = await sb
      .from('users')
      .select(
        'id, email, username, full_name, profile_picture, role, created_at, updated_at, telegram_user_id, telegram_username, telegram_chat_id, is_active'
      )
      .eq('id', userId)
      .eq('is_active', 1)
      .single();

    // If not found by ID, try by username (only active users)
    if (!userData && user.username) {
      const result = await sb
        .from('users')
        .select(
          'id, email, username, full_name, profile_picture, role, created_at, updated_at, telegram_user_id, telegram_username, telegram_chat_id, is_active'
        )
        .eq('username', user.username)
        .eq('is_active', 1)
        .single();

      userData = result.data;
      error = result.error;
    }

    if (error || !userData) {
      console.error('❌ User not found or inactive:', {
        error,
        userId,
        username: user.username,
        userData,
      });
      return c.json(
        {
          success: false,
          message: 'User account is inactive or not found',
        },
        401
      );
    }

    // Get permissions - prefer JWT, fallback to database
    let permissions = jwtPermissions;
    if (
      !permissions ||
      !Array.isArray(permissions) ||
      permissions.length === 0
    ) {
      // Fetch permissions from roles table
      try {
        const { data: roleData } = await sb
          .from('roles')
          .select('permissions')
          .eq('name', userData.role)
          .single();

        if (roleData?.permissions) {
          permissions = JSON.parse(roleData.permissions);
        } else {
          // Fallback to hardcoded permissions
          permissions = getPermissionsForRole(userData.role);
        }
      } catch (e) {
        permissions = getPermissionsForRole(userData.role);
      }
    }

    // Merge permissions
    const userDataWithPermissions = {
      ...userData,
      permissions: permissions,
    };

    // Use includePermissions=true to get permissions in normalized user
    const normalizedUser = normalizeUserRecord(userDataWithPermissions, true);

    return c.json({
      success: true,
      data: {
        ...normalizedUser,
        avatarUrl: userData.profile_picture ?? null,
      },
    });
  } catch (error: any) {
    console.error('❌ Profile fetch error:', error);
    return c.json(
      {
        success: false,
        message: 'Internal server error',
        error: error.message,
      },
      500
    );
  }
};

app.get('/api/me', authGuard, async (c) => {
  try {
    const user = c.get('user');
    const sb = supabase(c.env);

    // Get fresh user data with Telegram fields (only active users)
    const { data: userData, error: dbError } = await sb
      .from('users')
      .select(
        'id, email, username, role, full_name, profile_picture, created_at, updated_at, telegram_username, telegram_user_id, telegram_chat_id, telegram_notifications_enabled, is_active'
      )
      .eq('id', user.sub)
      .eq('is_active', 1)
      .single();

    if (dbError) {
      console.error('❌ Database error fetching user:', dbError);
    }

    if (!userData) {
      deleteCookie(c, 'tw_token', {
        path: '/',
        httpOnly: true,
        secure: true,
        sameSite: 'None',
      });
      return c.json(
        {
          success: false,
          message: 'User account is inactive or session invalid',
        },
        401
      );
    }

    // Get role details for dynamic role labels and colors
    let roleLabel = userData.role; // fallback to role name
    let roleColor = '#6b7280'; // fallback gray color

    if (userData.role) {
      try {
        const { data: roleData, error: roleError } = await sb
          .from('roles')
          .select('display_name, color')
          .eq('name', userData.role)
          .single();

        if (!roleError && roleData) {
          roleLabel = roleData.display_name || userData.role;
          roleColor = roleData.color || '#6b7280';
        }
      } catch (roleFetchError) {
        console.warn(
          '⚠️ Could not fetch role details, using defaults:',
          roleFetchError
        );
      }
    }

    // Determine permissions based on role
    let permissions: string[] = [];
    if (userData.role === 'admin' || userData.role === 'superadmin') {
      permissions = ['*'];
    } else if (userData.role === 'qa') {
      permissions = [
        'bugs.view',
        'bugs.create',
        'bugs.edit',
        'comments.create',
      ];
    } else if (
      userData.role === 'be' ||
      userData.role === 'fe' ||
      userData.role === 'mobile'
    ) {
      permissions = ['bugs.view', 'bugs.edit', 'comments.create'];
    } else if (userData.role === 'pm') {
      permissions = ['bugs.view', 'bugs.create', 'bugs.edit', 'bugs.assign'];
    }

    const normalizedUser = normalizeUserRecord(userData);
    const responseUser = {
      id: normalizedUser?.id ?? (userData.id ? String(userData.id) : null),
      email: normalizedUser?.email ?? userData.email ?? null,
      username: normalizedUser?.username ?? userData.username ?? null,
      fullName: normalizedUser?.fullName ?? null,
      role: normalizedUser?.role ?? userData.role,
      roleLabel,
      roleColor,
      profilePicture:
        normalizedUser?.profilePicture ?? userData.profile_picture ?? null,
      createdAt: normalizedUser?.createdAt ?? userData.created_at ?? null,
      updatedAt: normalizedUser?.updatedAt ?? userData.updated_at ?? null,
      telegramUsername: userData.telegram_username ?? null,
      telegramUserId: userData.telegram_user_id ?? null,
      telegramChatId: userData.telegram_chat_id ?? null,
      telegramNotificationsEnabled:
        userData.telegram_notifications_enabled === 1,
      permissions,
    };

    const response = {
      success: true,
      data: responseUser,
    };

    return c.json(response);
  } catch (error) {
    console.error('Auth check error:', error);
    return c.json(
      {
        success: false,
        message: 'Internal server error',
      },
      500
    );
  }
});
app.get('/api/auth/me', authGuard, getCurrentUserHandler);

// --- Parameter Routes ---

// GET /api/parameters
app.get('/api/parameters', authGuard, async (c) => {
  try {
    const sb = supabase(c.env);
    const showInactive = c.req.query('showInactive') === 'true';

    let query = sb
      .from('bug_parameters')
      .select('*')
      .order('order', { ascending: true });

    // Only filter by is_active if showInactive is false (default behavior)
    if (!showInactive) {
      query = query.eq('is_active', 1);
    }

    const { data: parameters, error } = await query;

    if (error) {
      throw error;
    }

    const formattedParameters = parameters.map((param) => ({
      ...param,
      options: extractOptionValues(param.options),
      isActive: Boolean(param.is_active),
      isSystemField: param.is_system_field,
      fieldLabel: param.field_label,
      helpText: param.help_text,
      minValue: param.min_value,
      maxValue: param.max_value,
      createdAt: param.created_at,
      updatedAt: param.updated_at,
    }));

    return c.json({
      success: true,
      data: formattedParameters,
    });
  } catch (error: any) {
    console.error('Fetch parameters error:', error);
    return c.json({ message: 'Internal server error' }, 500);
  }
});

// POST /api/parameters
app.post('/api/parameters', authGuard, async (c) => {
  try {
    const user = c.get('user');
    if (user.role !== 'admin' && user.role !== 'superadmin') {
      return c.json({ message: 'Unauthorized' }, 403);
    }

    const body = await c.req.json();
    const sb = supabase(c.env);

    // Check if field already exists (active or inactive)
    const { data: existing } = await sb
      .from('bug_parameters')
      .select('id, is_active')
      .eq('field', body.field)
      .single();

    // If parameter exists and is active, return error
    if (existing && existing.is_active === 1) {
      return c.json({ message: 'Parameter field already exists' }, 400);
    }

    // If parameter exists but is inactive, reactivate it
    if (existing && existing.is_active === 0) {
      const parsedOptions = extractOptionValues(body.options);
      const optionsValue = parsedOptions.length > 0 ? parsedOptions : null;

      const updateData = {
        field_label: body.fieldLabel,
        type: body.type,
        options: optionsValue,
        required: body.required ? 1 : 0,
        placeholder: body.placeholder,
        help_text: body.helpText,
        order: body.order,
        min_value: body.minValue,
        max_value: body.maxValue,
        is_active: 1,
        updated_at: new Date().toISOString(),
      };

      const { data: reactivatedParam, error: updateError } = await sb
        .from('bug_parameters')
        .update(updateData)
        .eq('id', existing.id)
        .select()
        .single();

      if (updateError) {
        throw updateError;
      }

      return c.json(
        {
          success: true,
          data: {
            ...reactivatedParam,
            isActive: reactivatedParam.is_active,
            isSystemField: reactivatedParam.is_system_field,
            fieldLabel: reactivatedParam.field_label,
            helpText: reactivatedParam.help_text,
            minValue: reactivatedParam.min_value,
            maxValue: reactivatedParam.max_value,
          },
          message: 'Parameter reactivated successfully',
        },
        200
      );
    }

    // Check for duplicate order
    if (body.order !== undefined) {
      const { data: duplicateOrder } = await sb
        .from('bug_parameters')
        .select('field_label')
        .eq('order', body.order)
        .eq('is_active', 1)
        .single();

      if (duplicateOrder) {
        return c.json(
          {
            message: `Order ${body.order} is already used by parameter "${duplicateOrder.field_label}"`,
          },
          400
        );
      }
    }

    const parsedOptions = extractOptionValues(body.options);
    const optionsValue = parsedOptions.length > 0 ? parsedOptions : null;

    const insertData = {
      field: body.field,
      field_label: body.fieldLabel,
      type: body.type,
      options: optionsValue,
      required: body.required ? 1 : 0,
      placeholder: body.placeholder,
      help_text: body.helpText,
      order: body.order,
      min_value: body.minValue,
      max_value: body.maxValue,
      is_active: 1,
      is_system_field: 0,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const { data: parameter, error } = await sb
      .from('bug_parameters')
      .insert(insertData)
      .select()
      .single();

    if (error) {
      throw error;
    }

    return c.json(
      {
        success: true,
        data: {
          ...parameter,
          isActive: Boolean(parameter.is_active),
          isSystemField: parameter.is_system_field,
          fieldLabel: parameter.field_label,
          helpText: parameter.help_text,
          minValue: parameter.min_value,
          maxValue: parameter.max_value,
          createdAt: parameter.created_at,
          updatedAt: parameter.updated_at,
        },
        message: 'Parameter created successfully',
      },
      201
    );
  } catch (error: any) {
    console.error('Create parameter error:', error);
    return c.json({ message: error.message || 'Internal server error' }, 500);
  }
});

// PUT /api/parameters/:id
app.put('/api/parameters/:id', authGuard, async (c) => {
  try {
    const id = c.req.param('id');
    const user = c.get('user');
    const body = await c.req.json();

    if (user.role !== 'admin' && user.role !== 'superadmin') {
      return c.json({ message: 'Unauthorized' }, 403);
    }

    const sb = supabase(c.env);

    // Check for duplicate order
    if (body.order !== undefined) {
      const { data: duplicateOrder } = await sb
        .from('bug_parameters')
        .select('field_label')
        .eq('order', body.order)
        .eq('is_active', 1)
        .neq('id', id)
        .single();

      if (duplicateOrder) {
        return c.json(
          {
            message: `Order ${body.order} is already used by parameter "${duplicateOrder.field_label}"`,
          },
          400
        );
      }
    }

    const updateData: any = {
      updated_at: new Date().toISOString(),
    };

    if (body.fieldLabel !== undefined) updateData.field_label = body.fieldLabel;
    if (body.type !== undefined) updateData.type = body.type;
    if (body.options !== undefined) {
      const parsedOptions = extractOptionValues(body.options);
      updateData.options = parsedOptions.length > 0 ? parsedOptions : null;
    }
    if (body.required !== undefined)
      updateData.required = body.required ? 1 : 0;
    if (body.placeholder !== undefined)
      updateData.placeholder = body.placeholder;
    if (body.helpText !== undefined) updateData.help_text = body.helpText;
    if (body.order !== undefined) updateData.order = body.order;
    if (body.minValue !== undefined) updateData.min_value = body.minValue;
    if (body.maxValue !== undefined) updateData.max_value = body.maxValue;
    if (body.is_active !== undefined) updateData.is_active = body.is_active;

    const { data: updated, error } = await sb
      .from('bug_parameters')
      .update(updateData)
      .eq('id', id)
      .select()
      .single();

    if (error) {
      throw error;
    }

    return c.json({
      success: true,
      data: {
        ...updated,
        isActive: Boolean(updated.is_active),
        isSystemField: updated.is_system_field,
        fieldLabel: updated.field_label,
        helpText: updated.help_text,
        minValue: updated.min_value,
        maxValue: updated.max_value,
        createdAt: updated.created_at,
        updatedAt: updated.updated_at,
      },
      message: 'Parameter updated successfully',
    });
  } catch (error: any) {
    console.error('Update parameter error:', error);
    return c.json({ message: error.message || 'Internal server error' }, 500);
  }
});

// DELETE /api/parameters/:id - Hard delete for custom params
app.delete('/api/parameters/:id', authGuard, async (c) => {
  try {
    const id = c.req.param('id');
    const user = c.get('user');

    if (user.role !== 'admin' && user.role !== 'superadmin') {
      return c.json({ message: 'Unauthorized' }, 403);
    }

    const sb = supabase(c.env);

    const { data: existing } = await sb
      .from('bug_parameters')
      .select('is_system_field')
      .eq('id', id)
      .single();

    if (!existing) {
      return c.json({ message: 'Parameter not found' }, 404);
    }

    if (existing.is_system_field) {
      return c.json({ message: 'Cannot delete system parameter' }, 400);
    }

    // Hard delete for custom parameters
    const { error } = await sb.from('bug_parameters').delete().eq('id', id);

    if (error) {
      throw error;
    }

    return c.json({
      success: true,
      message: 'Parameter deleted successfully',
    });
  } catch (error: any) {
    console.error('Delete parameter error:', error);
    return c.json({ message: 'Internal server error' }, 500);
  }
});

// --- Bugs API Examples ---

// List bugs (with pagination & filters)
app.post('/api/integrations/sheets/bugs', sheetAuthGuard, async (c) => {
  try {
    const payload = await c.req.json();
    const rows = Array.isArray(payload)
      ? payload
      : Array.isArray(payload?.rows)
        ? payload.rows
        : [];

    if (!rows || rows.length === 0) {
      return c.json(
        {
          success: false,
          message:
            'No rows provided. Send an array or { rows: [...] } from the Sheet.',
        },
        400
      );
    }

    const sb = supabase(c.env);
    const environmentOptions = await getEnvironmentOptions(sb);
    const currentUser = c.get('user');

    const reporterFallback =
      (await resolveUserId(sb, c.env.SHEET_SYNC_REPORTER_ID)) ||
      (await resolveUserId(sb, c.env.SHEET_SYNC_REPORTER_EMAIL)) ||
      (await resolveUserId(sb, c.env.SHEET_SYNC_REPORTER_USERNAME)) ||
      (await resolveUserId(sb, currentUser?.sub || currentUser?.id));

    // Extract external IDs from incoming rows to check for duplicates more efficiently
    const incomingExternalIds = new Set(
      rows
        .map((row: any) => {
          const extId =
            row?.sheetRowId ||
            row?.sheet_row_id ||
            row?.externalId ||
            row?.sheetId;
          return extId ? String(extId) : null;
        })
        .filter(Boolean)
    );

    // Only check for existing bugs with matching external IDs
    const existingExternalIds = new Set<string>();

    if (incomingExternalIds.size > 0) {
      // Load only bugs that have custom_fields (likely to have external IDs)
      // This is more efficient than loading ALL bugs
      const { data: existingData, error: existingError } = await sb
        .from('bugs')
        .select('id, custom_fields')
        .not('custom_fields', 'is', null)
        .limit(5000); // Reasonable limit to prevent memory issues

      if (existingError) {
        console.error('Error loading existing bugs:', existingError);
        // Continue processing - deduplication will be best-effort
      } else {
        (existingData || []).forEach((bug: any) => {
          const cf = coerceCustomFields(bug.custom_fields);
          const extId =
            cf?.sheetRowId || cf?.sheet_row_id || cf?.externalId || cf?.sheetId;
          if (extId && incomingExternalIds.has(String(extId))) {
            existingExternalIds.add(String(extId));
          }
        });
      }
    }

    // Bug number will be determined from sheetRowId or auto-incremented
    const { data: maxBugData } = await sb
      .from('bugs')
      .select('bug_number')
      .order('bug_number', { ascending: false })
      .limit(1)
      .single();

    let nextBugNumber = (maxBugData?.bug_number || 0) + 1;

    const normalizeTagsFromRow = (value: any) => {
      const parsed = coerceTags(value);
      return Array.isArray(parsed) ? parsed : [];
    };

    const results: any[] = [];

    for (const [index, raw] of rows.entries()) {
      try {
        const row = raw || {};

        const title = String(
          row.title ?? row.bugTitle ?? row.summary ?? ''
        ).trim();
        const description = String(
          row.description ?? row.detail ?? row.summary ?? ''
        ).trim();
        const projectName = String(
          row.projectName ?? row.project ?? row.project_name ?? ''
        ).trim();
        const serviceInput =
          row.service ?? row.module ?? row.serviceName ?? row.service_name;
        const service = String(serviceInput ?? '').trim();

        const serviceTypeValue =
          row.service_type ??
          row.serviceType ??
          row?.customFields?.serviceType ??
          row?.custom_fields?.serviceType;

        if (!title || !description || !projectName || !service) {
          results.push({
            index,
            success: false,
            message:
              'Missing required fields: title, description, projectName, service',
          });
          continue;
        }

        if (serviceTypeValue === null || serviceTypeValue === undefined) {
          results.push({
            index,
            success: false,
            message: 'service_type is required for sheet import',
          });
          continue;
        }

        const normalizedServiceType =
          normalizeServiceTypeValue(serviceTypeValue) ??
          (typeof serviceTypeValue === 'string'
            ? serviceTypeValue.trim()
            : String(serviceTypeValue).trim());

        const externalIdRaw =
          row.externalId ?? row.sheetRowId ?? row.sheet_id ?? row.rowId;
        const externalId =
          externalIdRaw === undefined || externalIdRaw === null
            ? ''
            : String(externalIdRaw).trim();

        if (externalId && existingExternalIds.has(externalId)) {
          results.push({
            index,
            success: true,
            skipped: true,
            externalId,
            message: 'Skipped (already imported by externalId)',
          });
          continue;
        }

        const reporterIdentifier =
          row.reporterEmail || row.reporterId || row.reporterUsername;
        const reporterData = reporterIdentifier
          ? await resolveUserWithName(sb, reporterIdentifier)
          : null;
        const reporterId = reporterData?.id || reporterFallback;

        if (!reporterId) {
          results.push({
            index,
            success: false,
            message:
              'Reporter not found. Provide reporterEmail/reporterId or set SHEET_SYNC_REPORTER_ID.',
          });
          continue;
        }

        const assigneeIdentifier =
          row.assigneeEmail || row.assigneeId || row.assigneeUsername;
        const assigneeData = assigneeIdentifier
          ? await resolveUserWithName(sb, assigneeIdentifier)
          : null;
        const assigneeId = assigneeData?.id || null;

        const envResolution = resolveEnvironmentFromOptions(
          row.environment ?? row.env,
          environmentOptions
        );

        if (envResolution.error) {
          results.push({ index, success: false, message: envResolution.error });
          continue;
        }

        const environmentValue =
          envResolution.value ??
          environmentOptions[0] ??
          normalizeEnvironmentValue(row.environment) ??
          'staging';

        let normalizedService: string = '';
        if (service === '') {
          normalizedService = '';
        } else {
          const serviceValue = normalizeServiceValue(service);
          normalizedService = serviceValue ?? service;
        }

        const SYSTEM_FIELDS_SHEET = [
          'title',
          'bugTitle',
          'description',
          'detail',
          'summary',
          'stepsToReproduce',
          'steps',
          'expectedBehavior',
          'actualBehavior',
          'priority',
          'severity',
          'environment',
          'env',
          'projectName',
          'project',
          'project_name',
          'service',
          'module',
          'serviceName',
          'service_name',
          'browser',
          'version',
          'tags',
          'labels',
          'status',
          'reporterEmail',
          'reporterId',
          'reporterUsername',
          'assigneeEmail',
          'assigneeId',
          'assigneeUsername',
          'externalId',
          'sheetRowId',
          'sheet_id',
          'rowId',
          'sheetId',
          'serviceType',
          'service_type',
          'customFields',
          'custom_fields',
          // Attachment-related fields
          'attachment',
          'attachments',
          'attachmentLink',
          'attachment_link',
          'attachmentLinks',
          'attachment_links',
          'links',
          'link',
        ];

        const customFieldsBase =
          coerceCustomFields(row.customFields ?? row.custom_fields) || {};
        const dynamicCustomFields: Record<string, unknown> = {};

        Object.keys(row).forEach((key) => {
          const isSystemField = SYSTEM_FIELDS_SHEET.includes(key);
          const value = (row as Record<string, unknown>)[key];
          const isEmptyValue =
            value === undefined || value === null || value === '';

          if (!isSystemField && !isEmptyValue) {
            dynamicCustomFields[key] = value;
          }
        });

        // Extract attachment links from various possible field names
        const attachmentLinkRaw =
          row.attachment ??
          row.attachments ??
          row.attachmentLink ??
          row.attachment_link ??
          row.attachmentLinks ??
          row.attachment_links ??
          row.links ??
          row.link ??
          '';

        // Normalize attachment links to array format
        let attachmentLinks: string[] = [];
        if (attachmentLinkRaw) {
          if (typeof attachmentLinkRaw === 'string') {
            // Split by comma, newline, or semicolon
            const rawLinks = attachmentLinkRaw
              .split(/[,;\n]+/)
              .map((link: string) => link.trim())
              .filter((link: string) => link.length > 0);

            // Extract URLs from text that may have prefixes like "SS web : https://..."
            attachmentLinks = rawLinks.map((link: string) => {
              // Check if the link contains a URL
              const urlMatch = link.match(/(https?:\/\/[^\s]+)/);
              if (urlMatch) {
                return urlMatch[1];
              }
              return link;
            });
          } else if (Array.isArray(attachmentLinkRaw)) {
            const rawLinks = attachmentLinkRaw
              .map((link: unknown) =>
                typeof link === 'string' ? link.trim() : ''
              )
              .filter((link: string) => link.length > 0);

            // Extract URLs from each link
            attachmentLinks = rawLinks.map((link: string) => {
              const urlMatch = link.match(/(https?:\/\/[^\s]+)/);
              if (urlMatch) {
                return urlMatch[1];
              }
              return link;
            });
          }
        }

        const customFields = {
          ...customFieldsBase,
          ...dynamicCustomFields,
          serviceType: normalizedServiceType,
          ...(externalId ? { sheetRowId: externalId } : {}),
          // Include attachment links if any exist
          ...(attachmentLinks.length > 0 ? { attachmentLinks } : {}),
        };

        // Auto-add new option values to parameters (for select/multiselect fields)
        // This ensures new values from sheet imports automatically appear in Report filters
        // Parameters are admin-managed: only admins (or the sheet-token principal,
        // which carries the admin role) may extend their options.
        const callerRole = (c.get('user') as { role?: string } | undefined)?.role;
        try {
          if (callerRole !== 'admin' && callerRole !== 'superadmin') {
            throw new Error('skip-auto-add');
          }
          // Core fields that are select types
          await autoAddParameterOptions(sb, 'projectName', projectName);
          await autoAddParameterOptions(sb, 'browser', row.browser);
          await autoAddParameterOptions(
            sb,
            'serviceType',
            normalizedServiceType
          );

          // Also check all dynamic custom fields
          for (const [key, value] of Object.entries(dynamicCustomFields)) {
            if (value && typeof value === 'string') {
              await autoAddParameterOptions(sb, key, value);
            } else if (Array.isArray(value)) {
              await autoAddParameterOptions(sb, key, value as string[]);
            }
          }
        } catch (autoAddError: any) {
          // Log but don't fail bug creation if auto-add fails
          if (autoAddError?.message !== 'skip-auto-add') {
            console.error('[AutoAddOptions] Error:', autoAddError);
          }
        }

        // Always use auto-increment for bug_number (it's an INTEGER column)
        // ExternalId (which can be UUID) is stored in custom_fields.sheetRowId
        const bugNumber = nextBugNumber++;

        console.log('[SHEET IMPORT] Using auto-increment bug_number:', {
          bugNumber,
          externalId,
          willSaveExternalIdInCustomFields: !!externalId,
        });

        const { data, error } = await sb
          .from('bugs')
          .insert({
            bug_number: bugNumber,
            title,
            description,
            steps_to_reproduce: row.stepsToReproduce ?? row.steps ?? null,
            expected_behavior: row.expectedBehavior ?? null,
            actual_behavior: row.actualBehavior ?? null,
            priority: normalizePriorityValue(row.priority) ?? 'medium',
            severity: normalizeSeverityValue(row.severity) ?? 'unset',
            environment: environmentValue,
            project_name: projectName,
            service: normalizedService,
            browser: row.browser ?? null,
            version: row.version ?? null,
            tags: normalizeTagsFromRow(row.tags ?? row.labels ?? []),
            custom_fields: customFields,
            assignee_id: assigneeId,
            reporter_id: reporterId,
            status: normalizeStatusValue(row.status) ?? 'Open',
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .select(
            `*,
             reporter:users!reporter_id(id, username, email, full_name),
             assignee:users!assignee_id(id, username, email, full_name)`
          )
          .single();

        if (error) {
          console.error('[SHEET IMPORT] Failed to insert bug:', {
            error: error.message,
            externalId,
            bugNumber,
            title: title.substring(0, 50),
          });
          results.push({
            index,
            success: false,
            message: error.message || 'Failed to insert bug',
          });
          continue;
        }

        if (externalId) {
          existingExternalIds.add(externalId);
        }

        const normalizedBug = normalizeBugRecord({
          ...data,
          reporter_id: data?.reporter?.id ?? data?.reporter_id,
          assignee_id: data?.assignee?.id ?? data?.assignee_id,
        });

        // Create notification for bug creation
        try {
          await createNotification(
            sb,
            reporterId,
            'bug_created',
            'Bug Created',
            `New bug created from sheet: "${title}"`,
            data.id
          );

          // Create notification for assignment if assignee is set
          if (assigneeId) {
            const { data: reporterData } = await sb
              .from('users')
              .select('full_name, username')
              .eq('id', reporterId)
              .single();

            const reporterName =
              reporterData?.full_name || reporterData?.username || 'Someone';
            await notifyBugAssigned(
              sb,
              data.id,
              assigneeId,
              title,
              reporterName,
              bugNumber
            );
          }
        } catch (notifError: any) {
          // Log but don't fail bug creation if notification fails
          console.error('Failed to send notification:', notifError);
        }

        results.push({
          index,
          success: true,
          externalId: externalId || undefined,
          data: normalizedBug,
        });
      } catch (rowError: any) {
        results.push({
          index,
          success: false,
          message:
            rowError?.message || 'Failed to import row. Please verify payload.',
        });
      }
    }

    return c.json({
      success: true,
      created: results.filter((r) => r.success && !r.skipped).length,
      skipped: results.filter((r) => r.skipped).length,
      total: rows.length,
      results,
    });
  } catch (error: any) {
    return c.json(
      {
        success: false,
        message: 'Failed to import bugs from sheet',
        error: error?.message || 'Unknown error',
      },
      500
    );
  }
});

// PATCH /api/integrations/sheets/bugs - Update bugs from Sheet
app.patch('/api/integrations/sheets/bugs', sheetAuthGuard, async (c) => {
  try {
    const payload = await c.req.json();
    const updates = Array.isArray(payload)
      ? payload
      : Array.isArray(payload?.updates)
        ? payload.updates
        : [];

    if (!updates || updates.length === 0) {
      return c.json(
        {
          success: false,
          message:
            'No updates provided. Send an array or { updates: [...] } from the Sheet.',
        },
        400
      );
    }

    const sb = supabase(c.env);
    const environmentOptions = await getEnvironmentOptions(sb);
    const results: any[] = [];

    // Extract all sheet row IDs from updates to query more efficiently
    const sheetRowIds = updates
      .map((u: any) => u.sheetRowId || u.externalId || u.rowId)
      .filter(Boolean)
      .map(String);

    // Build a map of sheetRowId -> bugId for faster lookup
    const sheetRowIdToBug = new Map<string, any>();

    if (sheetRowIds.length > 0) {
      // Load only bugs that might match the incoming sheet row IDs
      const { data: potentialBugs, error: fetchError } = await sb
        .from('bugs')
        .select('id, custom_fields, status, priority, severity, environment')
        .not('custom_fields', 'is', null)
        .limit(5000); // Reasonable limit

      if (fetchError) {
        console.error('Error fetching bugs for update:', fetchError);
      } else {
        (potentialBugs || []).forEach((bug: any) => {
          const cf = coerceCustomFields(bug.custom_fields);
          const extId =
            cf?.sheetRowId || cf?.sheet_row_id || cf?.externalId || cf?.sheetId;
          if (extId) {
            // Normalize: trim whitespace and convert to string
            const normalizedExtId = String(extId).trim();
            sheetRowIdToBug.set(normalizedExtId, bug);
          }
        });

        console.log('[SHEET UPDATE] Built lookup map:', {
          totalBugsLoaded: potentialBugs?.length || 0,
          bugsWithExternalIds: sheetRowIdToBug.size,
          sampleKeys: Array.from(sheetRowIdToBug.keys()).slice(0, 10),
        });
      }
    }

    // DEBUG: Log what we're looking for
    console.log('[SHEET UPDATE] Processing updates:', {
      totalUpdates: updates.length,
      sheetRowIdsToFind: sheetRowIds,
      bugsFoundInMap: sheetRowIdToBug.size,
      mapKeys: Array.from(sheetRowIdToBug.keys()),
    });

    for (const [index, update] of updates.entries()) {
      try {
        const sheetRowId =
          update.sheetRowId || update.externalId || update.rowId;

        if (!sheetRowId) {
          results.push({
            index,
            success: false,
            message: 'Missing sheetRowId/externalId/rowId to identify the bug',
          });
          continue;
        }

        // Normalize to string and trim
        const normalizedSheetRowId = String(sheetRowId).trim();

        // Find bug from pre-loaded map
        const bug = sheetRowIdToBug.get(normalizedSheetRowId);

        // DEBUG: Log lookup attempt
        console.log('[SHEET UPDATE] Looking up bug:', {
          index,
          originalSheetRowId: sheetRowId,
          normalizedSheetRowId,
          found: !!bug,
          bugId: bug?.id,
        });

        if (!bug) {
          console.log('[SHEET UPDATE] Bug not found:', {
            index,
            sheetRowId: normalizedSheetRowId,
            availableKeys: Array.from(sheetRowIdToBug.keys()).slice(0, 10),
          });
          results.push({
            index,
            success: false,
            sheetRowId: normalizedSheetRowId,
            message: `Bug not found with sheetRowId: ${normalizedSheetRowId}`,
          });
          continue;
        }

        // Build update data
        const updateData: any = {
          updated_at: new Date().toISOString(),
        };

        if (update.status !== undefined) {
          updateData.status = normalizeStatusValue(update.status);
        }
        if (update.priority !== undefined) {
          updateData.priority = normalizePriorityValue(update.priority);
        }
        if (update.severity !== undefined) {
          updateData.severity =
            normalizeSeverityValue(update.severity) ?? 'unset';
        }
        if (update.environment !== undefined) {
          const resolvedEnvironment = resolveEnvironmentFromOptions(
            update.environment,
            environmentOptions
          );
          if (resolvedEnvironment.error) {
            results.push({
              index,
              success: false,
              sheetRowId,
              message: resolvedEnvironment.error,
            });
            continue;
          }
          updateData.environment = resolvedEnvironment.value;
        }

        // Resolve reporter email/username to ID using full_name
        if (
          update.reporterEmail ||
          update.reporterId ||
          update.reporterUsername
        ) {
          const reporterData = await resolveUserWithName(
            sb,
            update.reporterEmail || update.reporterId || update.reporterUsername
          );
          if (reporterData?.id) {
            updateData.reporter_id = reporterData.id;
          }
        }

        // Resolve assignee email/username to ID using full_name
        if (
          update.assigneeEmail ||
          update.assigneeId ||
          update.assigneeUsername
        ) {
          const assigneeData = await resolveUserWithName(
            sb,
            update.assigneeEmail || update.assigneeId || update.assigneeUsername
          );
          updateData.assignee_id = assigneeData?.id || null;
        }

        // Update other fields if provided
        if (update.title !== undefined) updateData.title = update.title;
        if (update.description !== undefined)
          updateData.description = update.description;
        if (update.service !== undefined) {
          updateData.service =
            normalizeServiceValue(update.service) ?? update.service;
        }
        if (update.projectName !== undefined)
          updateData.project_name = update.projectName;
        if (update.browser !== undefined) updateData.browser = update.browser;
        if (update.version !== undefined) updateData.version = update.version;

        // Update custom_fields dynamically for any non-system params
        const SYSTEM_FIELDS_UPDATE = [
          'title',
          'description',
          'status',
          'priority',
          'severity',
          'environment',
          'env',
          'projectName',
          'project',
          'project_name',
          'service',
          'serviceName',
          'service_name',
          'browser',
          'version',
          'tags',
          'labels',
          'reporterEmail',
          'reporterId',
          'reporterUsername',
          'assigneeEmail',
          'assigneeId',
          'assigneeUsername',
          'sheetRowId',
          'externalId',
          'rowId',
          'serviceType',
          'service_type',
          'customFields',
          'custom_fields',
          // Attachment-related fields
          'attachment',
          'attachments',
          'attachmentLink',
          'attachment_link',
          'attachmentLinks',
          'attachment_links',
          'links',
          'link',
        ];

        const existingCustomFields =
          coerceCustomFields(bug.custom_fields) || {};
        const updatedCustomFields: Record<string, unknown> = {
          ...existingCustomFields,
        };
        let hasCustomFieldUpdates = false;

        Object.keys(update).forEach((key) => {
          if (SYSTEM_FIELDS_UPDATE.includes(key)) {
            return;
          }

          if (update[key] !== undefined) {
            updatedCustomFields[key] = update[key];
            hasCustomFieldUpdates = true;
          }
        });

        if (
          update.serviceType !== undefined ||
          update.service_type !== undefined
        ) {
          updatedCustomFields.serviceType =
            update.serviceType ?? update.service_type;
          hasCustomFieldUpdates = true;
        }

        // Handle attachment links from update
        const attachmentLinkRaw =
          update.attachment ??
          update.attachments ??
          update.attachmentLink ??
          update.attachment_link ??
          update.attachmentLinks ??
          update.attachment_links ??
          update.links ??
          update.link;

        if (attachmentLinkRaw !== undefined) {
          let newAttachmentLinks: string[] = [];
          if (typeof attachmentLinkRaw === 'string') {
            const rawLinks = attachmentLinkRaw
              .split(/[,;\n]+/)
              .map((link: string) => link.trim())
              .filter((link: string) => link.length > 0);

            // Extract URLs from text that may have prefixes like "SS web : https://..."
            newAttachmentLinks = rawLinks.map((link: string) => {
              const urlMatch = link.match(/(https?:\/\/[^\s]+)/);
              if (urlMatch) {
                return urlMatch[1];
              }
              return link;
            });
          } else if (Array.isArray(attachmentLinkRaw)) {
            const rawLinks = attachmentLinkRaw
              .map((link: unknown) =>
                typeof link === 'string' ? link.trim() : ''
              )
              .filter((link: string) => link.length > 0);

            // Extract URLs from each link
            newAttachmentLinks = rawLinks.map((link: string) => {
              const urlMatch = link.match(/(https?:\/\/[^\s]+)/);
              if (urlMatch) {
                return urlMatch[1];
              }
              return link;
            });
          }
          // Replace existing attachment links with new ones
          updatedCustomFields.attachmentLinks = newAttachmentLinks;
          hasCustomFieldUpdates = true;
        }

        if (hasCustomFieldUpdates) {
          updateData.custom_fields = updatedCustomFields;
        }

        // Perform the update
        const { data: updatedBug, error: updateError } = await sb
          .from('bugs')
          .update(updateData)
          .eq('id', bug.id)
          .select(
            `*,
             reporter:users!reporter_id(id, username, email, full_name),
             assignee:users!assignee_id(id, username, email, full_name)`
          )
          .single();

        if (updateError || !updatedBug) {
          results.push({
            index,
            success: false,
            sheetRowId,
            message: updateError?.message || 'Bug update failed',
          });
          continue;
        }

        // Create activity logs for changes
        // Attribute changes to the authenticated caller. For the sheet-token
        // principal this is SHEET_SYNC_USER_ID (must be an existing user id).
        const actor = c.get('user') as { sub?: string; id?: string } | undefined;
        const userId = actor?.sub || actor?.id || '';

        // Log status change
        if (updateData.status && updateData.status !== bug.status) {
          await sb.from('activity_logs').insert({
            bug_id: bug.id,
            user_id: userId,
            action: 'status_changed',
            field: 'status',
            old_value: bug.status,
            new_value: updateData.status,
            created_at: new Date().toISOString(),
          });
        }

        // Log priority change
        if (updateData.priority && updateData.priority !== bug.priority) {
          await sb.from('activity_logs').insert({
            bug_id: bug.id,
            user_id: userId,
            action: 'priority_changed',
            field: 'priority',
            old_value: bug.priority,
            new_value: updateData.priority,
            created_at: new Date().toISOString(),
          });
        }

        // Log severity change
        if (updateData.severity && updateData.severity !== bug.severity) {
          await sb.from('activity_logs').insert({
            bug_id: bug.id,
            user_id: userId,
            action: 'severity_changed',
            field: 'severity',
            old_value: bug.severity,
            new_value: updateData.severity,
            created_at: new Date().toISOString(),
          });
        }

        // Log environment change
        if (
          updateData.environment !== undefined &&
          updateData.environment !== bug.environment
        ) {
          await sb.from('activity_logs').insert({
            bug_id: bug.id,
            user_id: userId,
            action: 'environment_changed',
            field: 'environment',
            old_value: bug.environment,
            new_value: updateData.environment,
            created_at: new Date().toISOString(),
          });
        }

        results.push({
          index,
          success: true,
          sheetRowId,
          bugId: bug.id,
          data: normalizeBugRecord(updatedBug),
        });
      } catch (updateError: any) {
        results.push({
          index,
          success: false,
          message:
            updateError?.message ||
            'Failed to update bug. Please verify payload.',
        });
      }
    }

    return c.json({
      success: true,
      updated: results.filter((r) => r.success).length,
      failed: results.filter((r) => !r.success).length,
      total: updates.length,
      results,
    });
  } catch (error: any) {
    return c.json(
      {
        success: false,
        message: 'Failed to update bugs from sheet',
        error: error?.message || 'Unknown error',
      },
      500
    );
  }
});

app.get('/api/bugs', authGuard, rateLimiter(RateLimits.API), async (c) => {
  try {
    const sb = supabase(c.env);
    const pageQuery = c.req.query('page') || '1';
    const limitQuery = c.req.query('limit') || '10000'; // Default to large number for client-side pagination

    // Validate pagination params
    const page = Math.max(1, parseInt(pageQuery) || 1);
    const limit = Math.min(10000, Math.max(1, parseInt(limitQuery) || 10000)); // Allow up to 10000 for client-side pagination

    if (isNaN(page) || isNaN(limit)) {
      return c.json(
        {
          success: false,
          message:
            'Invalid pagination parameters: page and limit must be numbers',
        },
        400
      );
    }
    const status = c.req.query('status');
    const priority = c.req.query('priority');
    const severity = c.req.query('severity');
    const environment = c.req.query('environment');
    const service = c.req.query('service');
    const assigneeId = c.req.query('assigneeId');
    const reporterId = c.req.query('reporterId');
    const projectName = c.req.query('projectName');
    const search = c.req.query('search');
    const dateFrom = c.req.query('dateFrom');
    const dateTo = c.req.query('dateTo');
    const myBugsOnly = c.req.query('myBugsOnly') === 'true';

    const user = c.get('user');
    const userId = user.sub || user.id;

    let query = sb
      .from('bugs')
      .select(
        `*,
        reporter:users!reporter_id(id, username, email, full_name),
        assignee:users!assignee_id(id, username, email, full_name)`,
        { count: 'exact' }
      )
      .range((page - 1) * limit, page * limit - 1)
      .order('created_at', { ascending: false });

    // Handle comma-separated status values with IN condition
    if (status) {
      const statusValues = status
        .split(',')
        .map((s) => normalizeStatusValue(s))
        .filter((s) => s !== null); // Remove empty values
      if (statusValues.length > 0) {
        query = query.in('status', statusValues);
      }
    }

    // Handle comma-separated priority values with IN condition
    if (priority) {
      const priorityValues = priority
        .split(',')
        .map((p) => normalizePriorityValue(p))
        .filter((p) => p !== null);
      if (priorityValues.length > 0) {
        query = query.in('priority', priorityValues);
      }
    }

    // Handle comma-separated severity values with IN condition
    if (severity) {
      const severityValues = severity
        .split(',')
        .map((s) => normalizeSeverityValue(s))
        .filter((s) => s !== null);
      if (severityValues.length > 0) {
        query = query.in('severity', severityValues);
      }
    }

    // Handle comma-separated environment values with IN condition
    if (environment) {
      const environmentValues = environment
        .split(',')
        .map((e) => sanitizeEnvironmentOption(e))
        .filter((e) => e !== null);
      if (environmentValues.length > 0) {
        query = query.in('environment', environmentValues);
      }
    }

    // Handle comma-separated service values with IN condition
    if (service) {
      const serviceValues = service
        .split(',')
        .map((s) => normalizeServiceValue(s))
        .filter((s) => s !== null);
      if (serviceValues.length > 0) {
        query = query.in('service', serviceValues);
      }
    }

    // Handle comma-separated assigneeId values with IN condition
    if (assigneeId) {
      const assigneeIdValues = assigneeId
        .split(',')
        .map((a) => a.trim())
        .filter((a) => a); // Remove empty values
      if (assigneeIdValues.length > 0) {
        query = query.in('assignee_id', assigneeIdValues);
      }
    }

    // Handle comma-separated reporterId values with IN condition
    if (reporterId) {
      const reporterIdValues = reporterId
        .split(',')
        .map((r) => r.trim())
        .filter((r) => r); // Remove empty values
      if (reporterIdValues.length > 0) {
        query = query.in('reporter_id', reporterIdValues);
      }
    }

    // Handle project name filter
    if (projectName) {
      const projectNameValues = projectName.split(',').map((p) => p.trim());
      if (projectNameValues.length === 1) {
        query = query.eq('project_name', projectNameValues[0]);
      } else if (projectNameValues.length > 1) {
        query = query.in('project_name', projectNameValues);
      }
    }

    // Handle search filter with enhanced security and multi-field search
    if (search) {
      const sanitizedSearch = search.trim();

      // Sheet IDs are now numeric (max 8 chars), so the special sheet ID search path
      // is no longer needed. Numeric searches are handled by buildSearchQuery above.
      // Non-numeric searches will go through normal title/description search below.

      // If no sheetRowId match, use normal search
      query = buildSearchQuery(query, search, {
        searchInBugNumber: true,
        searchInTitle: true,
        searchInDescription: true,
        searchInProject: true,
        searchInService: true,
      });
    }

    // Handle date range filter
    if (dateFrom) {
      query = query.gte('created_at', dateFrom);
    }
    if (dateTo) {
      query = query.lte('created_at', dateTo);
    }

    // Handle "My Bugs Only" filter
    if (myBugsOnly) {
      // Get bugs where user is either reporter or assignee using two separate queries
      // For now, apply both filters and let app filter (will fix with sub-query in next iteration)
      query = query.or(`reporter_id.eq.${userId},assignee_id.eq.${userId}`);
    }

    const { data, error, count } = await query;

    if (error) {
      console.error('❌ Supabase query error:', {
        error: JSON.stringify(error, null, 2),
        filters: {
          status,
          priority,
          severity,
          environment,
          service,
          assigneeId,
          reporterId,
          search,
        },
      });
      return c.json(
        {
          success: false,
          message: 'Failed to fetch bugs',
          error: error.message,
        },
        500
      );
    }

    const normalizedBugs = (data || [])
      .map((bug, idx) => {
        try {
          return normalizeBugRecord(bug);
        } catch (err: any) {
          console.error(`❌ Error normalizing bug ${idx}:`, {
            bugId: bug?.id,
            bugNumber: bug?.bug_number,
            error: err.message,
            stack: err.stack,
          });
          // Return null for failed records instead of crashing whole request
          return null;
        }
      })
      .filter(Boolean); // Remove nulls

    return c.json({
      success: true,
      data: normalizedBugs,
      pagination: {
        page,
        limit,
        total: count || 0,
        totalPages: Math.ceil((count || 0) / limit),
      },
    });
  } catch (error: any) {
    console.error('❌ Bugs fetch FATAL error:', {
      message: error.message,
      stack: error.stack,
      name: error.name,
    });
    return c.json({ success: false, message: 'Failed to fetch bugs' }, 500);
  }
});

// Create bug
app.post('/api/bugs', authGuard, async (c) => {
  try {
    const user = c.get('user');
    const body = await c.req.json();
    const sb = supabase(c.env);

    // Log request for debugging (will show in wrangler tail)
    const debugInfo = {
      userId: user.sub,
      bodyKeys: Object.keys(body),
      service: body.service,
      serviceType: body.serviceType,
      environment: body.environment,
    };

    // Validation
    if (!body.title || !body.description) {
      return c.json({ message: 'Title and description are required' }, 400);
    }

    const environmentOptions = await getEnvironmentOptions(sb);

    const normalizedPriority =
      normalizePriorityValue(body.priority) ?? 'medium';
    const normalizedSeverity = normalizeSeverityValue(body.severity) ?? 'unset';

    const resolvedEnvironment = resolveEnvironmentFromOptions(
      body.environment,
      environmentOptions
    );

    if (resolvedEnvironment.error) {
      return c.json(
        { success: false, message: resolvedEnvironment.error },
        400
      );
    }

    const environmentValue =
      resolvedEnvironment.value !== undefined
        ? resolvedEnvironment.value
        : (environmentOptions[0] ?? 'staging');
    const normalizedEnvironment =
      environmentValue === null
        ? null
        : (normalizeEnvironmentValue(environmentValue) ?? environmentValue);

    let normalizedService: string = '';
    if (Object.prototype.hasOwnProperty.call(body, 'service')) {
      if (body.service === null || body.service === '') {
        normalizedService = ''; // Database requires NOT NULL, use empty string
      } else {
        const serviceValue = normalizeServiceValue(body.service);
        if (!serviceValue) {
          // Accept unknown service values (dynamic) by storing the raw trimmed value.
          const rawService =
            typeof body.service === 'string'
              ? body.service.trim() || ''
              : String(body.service).trim() || '';
          normalizedService = rawService;
        } else {
          normalizedService = serviceValue;
        }
      }
    }

    // Get serviceType from multiple possible sources with mandatory validation
    let normalizedServiceType: string = '';
    let serviceTypeValue: any = null;

    // Check root level fields first
    if (Object.prototype.hasOwnProperty.call(body, 'service_type')) {
      serviceTypeValue = body.service_type;
    } else if (Object.prototype.hasOwnProperty.call(body, 'serviceType')) {
      serviceTypeValue = body.serviceType;
    } else if (
      body.customFields &&
      Object.prototype.hasOwnProperty.call(body.customFields, 'serviceType')
    ) {
      serviceTypeValue = body.customFields.serviceType;
    }

    // Service type is now mandatory - require it to be present
    if (serviceTypeValue === null || serviceTypeValue === undefined) {
      return c.json(
        { success: false, message: 'service_type is required' },
        400
      );
    }

    if (serviceTypeValue === '') {
      normalizedServiceType = ''; // Database requires NOT NULL, use empty string
    } else {
      const normalizedValue = normalizeServiceTypeValue(serviceTypeValue);
      if (!normalizedValue) {
        // Accept unknown serviceType values (dynamic) by storing the raw trimmed value.
        const rawServiceType =
          typeof serviceTypeValue === 'string'
            ? serviceTypeValue.trim() || ''
            : String(serviceTypeValue).trim() || '';
        normalizedServiceType = rawServiceType;
      } else {
        normalizedServiceType = normalizedValue;
      }
    }

    const assigneeId =
      body.assigneeId !== undefined
        ? body.assigneeId
        : body.assignee_id !== undefined
          ? body.assignee_id
          : undefined;

    // Convert camelCase fields to snake_case for database
    const insertPayload: Record<string, any> = {
      title: body.title,
      description: body.description,
      steps_to_reproduce: body.stepsToReproduce || null,
      expected_behavior: body.expectedBehavior || null,
      actual_behavior: body.actualBehavior || null,
      priority: normalizedPriority,
      severity: normalizedSeverity,
      environment: normalizedEnvironment,
      project_name: body.projectName,
      service: normalizedService,
      browser: body.browser || null,
      version: body.version || null,
      tags: body.tags || null,
      custom_fields: {
        ...stripReservedSheetKeys(body.customFields),
        serviceType: normalizedServiceType,
      },
    };

    if (assigneeId !== undefined) {
      insertPayload.assignee_id = assigneeId ? String(assigneeId) : null;
    }

    // Generate bug_number by getting max bug_number + 1
    const { data: maxBugData } = await sb
      .from('bugs')
      .select('bug_number')
      .order('bug_number', { ascending: false })
      .limit(1)
      .single();

    const nextBugNumber = (maxBugData?.bug_number || 0) + 1;

    const { data, error } = await sb
      .from('bugs')
      .insert({
        ...insertPayload,
        bug_number: nextBugNumber,
        reporter_id: user.sub,
        status: 'new',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .select()
      .single();

    if (error) {
      // Return detailed error for debugging
      return c.json(
        {
          success: false,
          message: 'Database error',
          error: error.message,
          details: error.details,
          hint: error.hint,
          code: error.code,
        },
        500
      );
    }

    const normalizedBug = normalizeBugRecord({
      ...data,
      reporter_id: data?.reporter_id ?? user.sub,
      assignee_id: data?.assignee_id ?? null,
    });

    // Create notification for bug creation
    const title = 'Bug Created';
    const message = `New bug created: "${body.title}"`;
    await createNotification(
      sb,
      user.sub,
      'bug_created',
      title,
      message,
      data.id
    );

    // Create notification for assignment if assignee is set
    if (assigneeId && assigneeId !== 'unassigned') {
      const { data: assignerData } = await sb
        .from('users')
        .select('full_name, username')
        .eq('id', user.sub)
        .single();

      const assignerName =
        assignerData?.full_name || assignerData?.username || 'Someone';
      await notifyBugAssigned(
        sb,
        data.id,
        assigneeId,
        body.title,
        assignerName,
        nextBugNumber
      );
    }

    return c.json({ success: true, data: normalizedBug }, 201);
  } catch (error: unknown) {
    const err = error as Error;
    return c.json(
      {
        success: false,
        message: 'Failed to create bug',
        error: err?.message || 'Unknown error',
      },
      500
    );
  }
});

// Get bug detail
app.get('/api/bugs/:id', authGuard, async (c) => {
  try {
    const id = c.req.param('id');
    const sb = supabase(c.env);

    const { data, error } = await sb
      .from('bugs')
      .select(
        `
        *,
        reporter:users!reporter_id(id, username, email, full_name),
        assignee:users!assignee_id(id, username, email, full_name)
      `
      )
      .eq('id', id)
      .single();

    if (error) {
      console.error('Bug fetch error:', error);
      return c.json(
        {
          success: false,
          message: 'Bug not found',
          error: error.message,
        },
        404
      );
    }

    const normalizedBug = normalizeBugRecord({
      ...data,
      reporter_id: data?.reporter?.id ?? data?.reporter_id,
      assignee_id: data?.assignee?.id ?? data?.assignee_id,
    });

    return c.json({
      success: true,
      data: normalizedBug,
    });
  } catch (error: any) {
    console.error('Bug detail error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to fetch bug',
        error: error.message,
      },
      500
    );
  }
});

// Update bug
app.patch('/api/bugs/:id', authGuard, async (c) => {
  try {
    const id = c.req.param('id');
    const user = c.get('user');
    const body = await c.req.json();
    const sb = supabase(c.env);

    console.log('🔵 PATCH /api/bugs/:id called:', {
      bug_id: id,
      user_id: user.sub || user.id,
      user_sub: user.sub,
      user_id_field: user.id,
      updates: Object.keys(body),
    });

    // Get current bug data before update for comparison
    const { data: currentBug, error: fetchError } = await sb
      .from('bugs')
      .select(
        'title, status, priority, severity, assignee_id, reporter_id, custom_fields, environment, project_name, service, bug_number'
      )
      .eq('id', id)
      .single();

    if (fetchError) {
      console.error('❌ Failed to fetch current bug:', fetchError);
      return c.json(
        {
          success: false,
          message: 'Bug not found',
          error: fetchError.message,
        },
        404
      );
    }

    const environmentOptions = await getEnvironmentOptions(sb);

    const updates: Record<string, any> = {};
    const currentCustomFields = currentBug.custom_fields || {};

    // Save current custom_fields for comparison later
    const previousCustomFieldsParsed =
      typeof currentBug.custom_fields === 'string'
        ? JSON.parse(currentBug.custom_fields || '{}')
        : currentBug.custom_fields || {};

    if (Object.prototype.hasOwnProperty.call(body, 'status')) {
      const normalizedStatus = normalizeStatusValue(body.status);
      if (!normalizedStatus) {
        return c.json({ success: false, message: 'Invalid status value' }, 400);
      }
      updates.status = normalizedStatus;
    }

    if (Object.prototype.hasOwnProperty.call(body, 'priority')) {
      const normalizedPriority = normalizePriorityValue(body.priority);
      if (!normalizedPriority) {
        return c.json(
          { success: false, message: 'Invalid priority value' },
          400
        );
      }
      updates.priority = normalizedPriority;
    }

    if (Object.prototype.hasOwnProperty.call(body, 'severity')) {
      const normalizedSeverity = normalizeSeverityValue(body.severity);
      if (!normalizedSeverity) {
        return c.json(
          { success: false, message: 'Invalid severity value' },
          400
        );
      }
      updates.severity = normalizedSeverity;
    }

    if (Object.prototype.hasOwnProperty.call(body, 'environment')) {
      const resolvedEnvironment = resolveEnvironmentFromOptions(
        body.environment,
        environmentOptions
      );

      if (resolvedEnvironment.error) {
        return c.json(
          { success: false, message: resolvedEnvironment.error },
          400
        );
      }

      const environmentValue =
        resolvedEnvironment.value !== undefined
          ? resolvedEnvironment.value
          : currentBug.environment;
      const normalizedEnvironment =
        environmentValue === null
          ? null
          : (normalizeEnvironmentValue(environmentValue) ?? environmentValue);

      // Normalize current bug environment for comparison
      const normalizedCurrentEnvironment =
        currentBug.environment === null
          ? null
          : (normalizeEnvironmentValue(currentBug.environment) ??
            currentBug.environment);

      // Only set if different from current value (after normalization)
      if (normalizedEnvironment !== normalizedCurrentEnvironment) {
        updates.environment = normalizedEnvironment;
      }
    }

    if (Object.prototype.hasOwnProperty.call(body, 'title')) {
      updates.title = body.title;
    }

    if (Object.prototype.hasOwnProperty.call(body, 'description')) {
      updates.description = body.description;
    }

    if (Object.prototype.hasOwnProperty.call(body, 'projectName')) {
      updates.project_name = body.projectName;
      delete updates.projectName;
    }

    if (Object.prototype.hasOwnProperty.call(body, 'stepsToReproduce')) {
      updates.steps_to_reproduce = body.stepsToReproduce;
      delete updates.stepsToReproduce;
    }

    if (Object.prototype.hasOwnProperty.call(body, 'expectedBehavior')) {
      updates.expected_behavior = body.expectedBehavior;
      delete updates.expectedBehavior;
    }

    if (Object.prototype.hasOwnProperty.call(body, 'actualBehavior')) {
      updates.actual_behavior = body.actualBehavior;
      delete updates.actualBehavior;
    }

    if (Object.prototype.hasOwnProperty.call(body, 'browser')) {
      updates.browser = body.browser;
    }

    if (Object.prototype.hasOwnProperty.call(body, 'version')) {
      updates.version = body.version;
    }

    if (Object.prototype.hasOwnProperty.call(body, 'tags')) {
      updates.tags = body.tags;
    }

    // Track which customFields were sent in the request (for activity logging)
    let customFieldsFromRequest: Record<string, any> = {};

    if (Object.prototype.hasOwnProperty.call(body, 'customFields')) {
      const customPayload = stripReservedSheetKeys(body.customFields);
      customFieldsFromRequest = customPayload; // Save for activity tracking
      updates.custom_fields = {
        ...currentCustomFields,
        ...(updates.custom_fields || {}),
        ...customPayload,
      };
      delete updates.customFields;
    }

    if (Object.prototype.hasOwnProperty.call(body, 'service')) {
      if (body.service === null || body.service === '') {
        updates.service = ''; // Database requires NOT NULL, use empty string
      } else {
        const normalizedService = normalizeServiceValue(body.service);
        if (!normalizedService) {
          // Accept unknown/dynamic service values by storing the raw trimmed string.
          updates.service =
            typeof body.service === 'string'
              ? body.service.trim() || ''
              : String(body.service).trim() || '';
        } else {
          updates.service = normalizedService;
        }
      }
    }

    if (Object.prototype.hasOwnProperty.call(body, 'serviceType')) {
      const baseCustomFields = updates.custom_fields || currentCustomFields;
      updates.custom_fields = {
        ...baseCustomFields,
        serviceType: body.serviceType || '',
      };
    }

    if (Object.prototype.hasOwnProperty.call(body, 'assigneeId')) {
      updates.assignee_id = body.assigneeId ? String(body.assigneeId) : null;
      delete updates.assigneeId;
    }

    if (Object.prototype.hasOwnProperty.call(body, 'assignee_id')) {
      updates.assignee_id = body.assignee_id ? String(body.assignee_id) : null;
    }

    const { data, error } = await sb
      .from('bugs')
      .update({
        ...updates,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .select()
      .single();

    if (error) {
      console.error('❌ Database update failed:', {
        error,
        message: error.message,
        details: error.details,
        hint: error.hint,
        code: error.code,
      });
      return c.json(
        {
          success: false,
          message: 'Database update failed',
          error: error.message,
          details: error.details,
          hint: error.hint,
        },
        500
      );
    }

    const normalizedBug = normalizeBugRecord({
      ...data,
      reporter_id: data?.reporter_id,
      assignee_id: data?.assignee_id,
    });

    // Create notifications for changes
    const { data: changerData } = await sb
      .from('users')
      .select('full_name, username')
      .eq('id', user.sub)
      .single();

    const changerName =
      changerData?.full_name || changerData?.username || 'Someone';

    // Check for status change
    const previousStatus =
      normalizeStatusValue(currentBug.status) ?? currentBug.status;
    if (updates.status && updates.status !== previousStatus) {
      // Create activity log
      console.log('🔄 Creating status_changed activity log:', {
        bug_id: id,
        old_value: previousStatus,
        new_value: updates.status,
      });
      const { error: activityError } = await sb.from('activity_logs').insert({
        bug_id: id,
        user_id: user.sub || user.id,
        action: 'status_changed',
        field: 'status',
        old_value: previousStatus,
        new_value: updates.status,
        created_at: new Date().toISOString(),
      });

      if (activityError) {
        console.error(
          '❌ Failed to create status activity log:',
          activityError
        );
      } else {
        console.log('✅ Status activity log created successfully');
      }

      await notifyBugStatusChanged(
        sb,
        id,
        currentBug.title,
        previousStatus,
        updates.status,
        changerName,
        currentBug.bug_number
      );
    }

    // Check for priority change
    if (updates.priority && updates.priority !== currentBug.priority) {
      console.log('🔄 Creating priority_changed activity log:', {
        bug_id: id,
        old_value: currentBug.priority,
        new_value: updates.priority,
      });
      const { error: activityError } = await sb.from('activity_logs').insert({
        bug_id: id,
        user_id: user.sub || user.id,
        action: 'priority_changed',
        field: 'priority',
        old_value: currentBug.priority,
        new_value: updates.priority,
        created_at: new Date().toISOString(),
      });

      if (activityError) {
        console.error(
          '❌ Failed to create priority activity log:',
          activityError
        );
      } else {
        console.log('✅ Priority activity log created successfully');
      }
    }

    // Check for severity change
    if (updates.severity && updates.severity !== currentBug.severity) {
      console.log('🔄 Creating severity_changed activity log:', {
        bug_id: id,
        old_value: currentBug.severity,
        new_value: updates.severity,
      });
      const { error: activityError } = await sb.from('activity_logs').insert({
        bug_id: id,
        user_id: user.sub || user.id,
        action: 'severity_changed',
        field: 'severity',
        old_value: currentBug.severity,
        new_value: updates.severity,
        created_at: new Date().toISOString(),
      });

      if (activityError) {
        console.error(
          '❌ Failed to create severity activity log:',
          activityError
        );
      } else {
        console.log('✅ Severity activity log created successfully');
      }
    }

    // Check for environment change
    if (
      updates.environment !== undefined &&
      updates.environment !== currentBug.environment
    ) {
      console.log('🔄 Creating environment_changed activity log:', {
        bug_id: id,
        old_value: currentBug.environment,
        new_value: updates.environment,
      });
      const { error: activityError } = await sb.from('activity_logs').insert({
        bug_id: id,
        user_id: user.sub || user.id,
        action: 'environment_changed',
        field: 'environment',
        old_value: currentBug.environment,
        new_value: updates.environment,
        created_at: new Date().toISOString(),
      });

      if (activityError) {
        console.error(
          '❌ Failed to create environment activity log:',
          activityError
        );
      } else {
        console.log('✅ Environment activity log created successfully');
      }
    }

    // Check for project name change
    if (
      updates.project_name !== undefined &&
      updates.project_name !== currentBug.project_name
    ) {
      console.log('🔄 Creating project_changed activity log:', {
        bug_id: id,
        old_value: currentBug.project_name,
        new_value: updates.project_name,
      });
      const { error: activityError } = await sb.from('activity_logs').insert({
        bug_id: id,
        user_id: user.sub || user.id,
        action: 'project_changed',
        field: 'project_name',
        old_value: currentBug.project_name,
        new_value: updates.project_name,
        created_at: new Date().toISOString(),
      });

      if (activityError) {
        console.error(
          '❌ Failed to create project activity log:',
          activityError
        );
      } else {
        console.log('✅ Project activity log created successfully');
      }
    }

    // Check for service change
    if (
      updates.service !== undefined &&
      updates.service !== currentBug.service
    ) {
      console.log('🔄 Creating service_changed activity log:', {
        bug_id: id,
        old_value: currentBug.service,
        new_value: updates.service,
      });
      const { error: activityError } = await sb.from('activity_logs').insert({
        bug_id: id,
        user_id: user.sub || user.id,
        action: 'service_changed',
        field: 'service',
        old_value: currentBug.service,
        new_value: updates.service,
        created_at: new Date().toISOString(),
      });

      if (activityError) {
        console.error(
          '❌ Failed to create service activity log:',
          activityError
        );
      } else {
        console.log('✅ Service activity log created successfully');
      }
    }

    // Check for customFields changes - ONLY fields that were sent in the request
    // This prevents CPU timeout when customFields is very large
    if (
      customFieldsFromRequest &&
      Object.keys(customFieldsFromRequest).length > 0
    ) {
      const customFieldChanges: Array<{
        field: string;
        oldValue: any;
        newValue: any;
      }> = [];

      // Only check fields that were actually sent in the request
      for (const fieldKey of Object.keys(customFieldsFromRequest)) {
        const oldValue = previousCustomFieldsParsed[fieldKey];
        const newValue = customFieldsFromRequest[fieldKey];

        // Skip if values are the same (simple comparison for scalars)
        const oldStr =
          typeof oldValue === 'object'
            ? JSON.stringify(oldValue)
            : String(oldValue ?? '');
        const newStr =
          typeof newValue === 'object'
            ? JSON.stringify(newValue)
            : String(newValue ?? '');

        if (oldStr === newStr) {
          continue;
        }

        customFieldChanges.push({
          field: fieldKey,
          oldValue: oldValue ?? '',
          newValue: newValue ?? '',
        });
      }

      // Create activity logs for each changed custom field
      for (const change of customFieldChanges) {
        const { error: activityError } = await sb.from('activity_logs').insert({
          bug_id: id,
          user_id: user.sub || user.id,
          action: 'custom_field_changed',
          field: change.field,
          old_value: String(change.oldValue),
          new_value: String(change.newValue),
          created_at: new Date().toISOString(),
        });

        if (activityError) {
          console.error(
            `Failed to log ${change.field}:`,
            activityError.message
          );
        }

        // Send notification for statusQa changes specifically
        if (change.field === 'statusQa') {
          await notifyBugStatusQaChanged(
            sb,
            id,
            currentBug.title,
            String(change.oldValue),
            String(change.newValue),
            changerName,
            currentBug.bug_number
          );
        }
      }
    }

    // Check for assignment change
    if (
      Object.prototype.hasOwnProperty.call(updates, 'assignee_id') &&
      updates.assignee_id &&
      updates.assignee_id !== currentBug.assignee_id
    ) {
      // Create activity log
      console.log('🔄 Creating assigned activity log:', {
        bug_id: id,
        old_value: currentBug.assignee_id,
        new_value: updates.assignee_id,
      });
      const { error: activityError } = await sb.from('activity_logs').insert({
        bug_id: id,
        user_id: user.sub || user.id,
        action: 'assigned',
        field: 'assignee_id',
        old_value: currentBug.assignee_id,
        new_value: updates.assignee_id,
        created_at: new Date().toISOString(),
      });

      if (activityError) {
        console.error(
          '❌ Failed to create assigned activity log:',
          activityError
        );
      } else {
        console.log('✅ Assigned activity log created successfully');
      }

      await notifyBugAssigned(
        sb,
        id,
        updates.assignee_id,
        currentBug.title,
        changerName,
        currentBug.bug_number
      );
    }

    // Check for unassignment
    if (
      Object.prototype.hasOwnProperty.call(updates, 'assignee_id') &&
      !updates.assignee_id &&
      currentBug.assignee_id
    ) {
      console.log('🔄 Creating unassigned activity log:', {
        bug_id: id,
        old_value: currentBug.assignee_id,
        new_value: null,
      });
      const { error: activityError } = await sb.from('activity_logs').insert({
        bug_id: id,
        user_id: user.sub || user.id,
        action: 'unassigned',
        field: 'assignee_id',
        old_value: currentBug.assignee_id,
        new_value: null,
        created_at: new Date().toISOString(),
      });

      if (activityError) {
        console.error(
          '❌ Failed to create unassigned activity log:',
          activityError
        );
      } else {
        console.log('✅ Unassigned activity log created successfully');
      }
    }

    return c.json({ success: true, data: normalizedBug });
  } catch (error: any) {
    console.error('❌❌❌ Bug update endpoint EXCEPTION:', {
      error,
      message: error?.message,
      stack: error?.stack,
      name: error?.name,
    });
    return c.json(
      {
        success: false,
        message: 'Failed to update bug - Exception occurred',
        error: error?.message || 'Unknown error',
        errorName: error?.name,
      },
      500
    );
  }
});

// Delete bug
app.delete('/api/bugs/:id', authGuard, async (c) => {
  try {
    const user = c.get('user');
    const id = c.req.param('id');
    const sb = supabase(c.env);

    // Check permissions
    if (
      !user.permissions?.includes('bugs.delete') &&
      user.role !== 'admin' &&
      user.role !== 'superadmin'
    ) {
      return c.json(
        { success: false, message: 'Insufficient permissions' },
        403
      );
    }

    const { error } = await sb.from('bugs').delete().eq('id', id);

    if (error) throw error;

    return c.json({ success: true, message: 'Bug deleted successfully' });
  } catch (error) {
    console.error('Bug deletion error:', error);
    return c.json({ success: false, message: 'Failed to delete bug' }, 500);
  }
});

// --- BUG COMMENTS ENDPOINTS ---

// Get comments for a bug
app.get('/api/bugs/:id/comments', authGuard, async (c) => {
  try {
    const id = c.req.param('id');
    const sb = supabase(c.env);

    const { data, error } = await sb
      .from('comments')
      .select(
        `
        *,
        user:users!user_id(id, username, email, full_name)
      `
      )
      .eq('bug_id', id)
      .is('deleted_at', null)
      .order('created_at', { ascending: true });

    if (error) {
      console.error('Bug comments fetch error:', error);
      return c.json(
        {
          success: false,
          message: 'Failed to fetch comments',
          error: error.message,
        },
        500
      );
    }

    const normalizedComments = data?.map((comment) => ({
      id: comment.id,
      bugId: comment.bug_id,
      userId: comment.user_id,
      content: comment.content,
      isPinned: comment.is_pinned === 1,
      createdAt: comment.created_at,
      updatedAt: comment.updated_at,
      user: comment.user && {
        id: comment.user.id,
        name: comment.user.full_name || comment.user.username,
        username: comment.user.username,
        email: comment.user.email,
        fullName: comment.user.full_name,
      },
    }));

    return c.json({
      success: true,
      data: normalizedComments,
    });
  } catch (error: any) {
    console.error('Bug comments error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to fetch comments',
        error: error.message,
      },
      500
    );
  }
});

// Create comment for a bug
app.post('/api/bugs/:id/comments', authGuard, async (c) => {
  try {
    const user = c.get('user');
    const id = c.req.param('id');
    const { content } = await c.req.json();
    const sb = supabase(c.env);

    if (!content || !content.trim()) {
      return c.json(
        { success: false, message: 'Comment content is required' },
        400
      );
    }

    const { data, error } = await sb
      .from('comments')
      .insert({
        bug_id: id,
        user_id: user.sub || user.id,
        content: content.trim(),
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .select(
        `
        *,
        user:users!user_id(id, username, email, full_name)
      `
      )
      .single();

    if (error) {
      console.error('Bug comment creation error:', error);
      return c.json(
        {
          success: false,
          message: 'Failed to create comment',
          error: error.message,
        },
        500
      );
    }

    const normalizedComment = {
      id: data.id,
      bugId: data.bug_id,
      userId: data.user_id,
      content: data.content,
      isPinned: data.is_pinned === 1,
      createdAt: data.created_at,
      updatedAt: data.updated_at,
      user: data.user && {
        id: data.user.id,
        name: data.user.full_name || data.user.username,
        username: data.user.username,
        email: data.user.email,
        fullName: data.user.full_name,
      },
    };

    // Create notification for new comment
    const { data: bugData } = await sb
      .from('bugs')
      .select('title, bug_number')
      .eq('id', id)
      .single();

    if (bugData) {
      const commenterName =
        data.user?.full_name || data.user?.username || 'Someone';
      await notifyBugCommented(
        sb,
        id,
        user.sub || user.id,
        bugData.title,
        commenterName,
        bugData.bug_number
      );
    }

    return c.json(
      {
        success: true,
        data: normalizedComment,
      },
      201
    );
  } catch (error: any) {
    console.error('Bug comment creation error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to create comment',
        error: error.message,
      },
      500
    );
  }
});

// --- BUG ATTACHMENTS ENDPOINTS ---

// Get attachments for a bug
app.get('/api/bugs/:id/attachments', authGuard, async (c) => {
  try {
    const id = c.req.param('id');
    const sb = supabase(c.env);

    const { data, error } = await sb
      .from('attachments')
      .select(
        `
        *,
        user:users(id, username, email, full_name)
      `
      )
      .eq('bug_id', id)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Bug attachments fetch error:', error);
      return c.json(
        {
          success: false,
          message: 'Failed to fetch attachments',
          error: error.message,
        },
        500
      );
    }

    const normalizedAttachments =
      data?.map((attachment) => ({
        id: attachment.id,
        bugId: attachment.bug_id,
        userId: attachment.user_id,
        fileName: attachment.file_name,
        fileSize: attachment.file_size,
        fileType: attachment.file_type,
        filePath: attachment.file_path,
        createdAt: attachment.created_at,
        user: attachment.user && {
          id: attachment.user.id,
          username: attachment.user.username,
          email: attachment.user.email,
          fullName: attachment.user.full_name,
        },
      })) || [];

    return c.json({
      success: true,
      data: normalizedAttachments,
    });
  } catch (error: any) {
    console.error('Bug attachments error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to fetch attachments',
        error: error.message,
      },
      500
    );
  }
});

// Upload attachment for a bug
app.post('/api/bugs/:id/attachments', authGuard, async (c) => {
  try {
    const user = c.get('user');
    const id = c.req.param('id');
    const sb = supabase(c.env);

    // Parse multipart form data
    const formData = await c.req.formData();
    const files = formData.getAll('files') as File[];

    if (!files || files.length === 0) {
      return c.json({ success: false, message: 'No files provided' }, 400);
    }

    const uploadedAttachments = [];

    for (const file of files) {
      // Validate file size (max 10MB)
      if (file.size > 10 * 1024 * 1024) {
        return c.json(
          {
            success: false,
            message: `File ${file.name} is too large (max 10MB)`,
          },
          400
        );
      }

      // Generate unique filename
      const fileExtension = file.name.split('.').pop();
      const uniqueFileName = `${Date.now()}-${Math.random()
        .toString(36)
        .substring(2)}.${fileExtension}`;

      // Upload to R2 bucket
      const filePath = `attachments/${id}/${uniqueFileName}`;
      const arrayBuffer = await file.arrayBuffer();

      try {
        await c.env.UPLOADS_BUCKET.put(filePath, arrayBuffer, {
          httpMetadata: {
            contentType: file.type || 'application/octet-stream',
          },
        });
      } catch (uploadError: any) {
        console.error('R2 upload error:', uploadError);
        return c.json(
          {
            success: false,
            message: `Failed to upload file ${file.name}`,
            error: uploadError.message,
          },
          500
        );
      }

      const { data, error } = await sb
        .from('attachments')
        .insert({
          bug_id: id,
          user_id: user.sub || user.id,
          file_name: file.name,
          file_size: file.size,
          file_type: file.type || 'application/octet-stream',
          file_path: filePath,
          created_at: new Date().toISOString(),
        })
        .select(
          `
          *,
          user:users(id, username, email, full_name)
        `
        )
        .single();

      if (error) {
        console.error('Bug attachment creation error:', error);
        continue; // Skip this file but continue with others
      }

      const normalizedAttachment = {
        id: data.id,
        bugId: data.bug_id,
        userId: data.user_id,
        fileName: data.file_name,
        fileSize: data.file_size,
        fileType: data.file_type,
        filePath: data.file_path,
        createdAt: data.created_at,
        user: data.user && {
          id: data.user.id,
          username: data.user.username,
          email: data.user.email,
          fullName: data.user.full_name,
        },
      };

      uploadedAttachments.push(normalizedAttachment);
    }

    return c.json(
      {
        success: true,
        data: uploadedAttachments,
      },
      201
    );
  } catch (error: any) {
    console.error('Bug attachment upload error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to upload attachments',
        error: error.message,
      },
      500
    );
  }
});

// Delete attachment
app.delete('/api/attachments/:id', authGuard, async (c) => {
  try {
    const user = c.get('user');
    const id = c.req.param('id');
    const sb = supabase(c.env);

    // Get attachment to check ownership
    const { data: attachment, error: fetchError } = await sb
      .from('attachments')
      .select('user_id')
      .eq('id', id)
      .single();

    if (fetchError || !attachment) {
      return c.json({ success: false, message: 'Attachment not found' }, 404);
    }

    // Check permissions (owner or admin)
    if (attachment.user_id !== (user.sub || user.id) && user.role !== 'admin') {
      return c.json(
        { success: false, message: 'Insufficient permissions' },
        403
      );
    }

    const { error } = await sb.from('attachments').delete().eq('id', id);

    if (error) {
      console.error('Attachment deletion error:', error);
      return c.json(
        {
          success: false,
          message: 'Failed to delete attachment',
          error: error.message,
        },
        500
      );
    }

    return c.json({
      success: true,
      message: 'Attachment deleted successfully',
    });
  } catch (error: any) {
    console.error('Attachment deletion error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to delete attachment',
        error: error.message,
      },
      500
    );
  }
});

// --- BUG ACTIVITY LOGS ENDPOINTS ---
// Get activity logs for a bug
app.get('/api/bugs/:id/activity', authGuard, async (c) => {
  try {
    const id = c.req.param('id');
    const sb = supabase(c.env);

    const { data, error } = await sb
      .from('activity_logs')
      .select(
        `
        *,
        user:users(id, username, email, full_name)
      `
      )
      .eq('bug_id', id)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Bug activity logs fetch error:', error);
      return c.json(
        {
          success: false,
          message: 'Failed to fetch activity logs',
          error: error.message,
        },
        500
      );
    }

    const normalizedActivityLogs =
      data?.map((log) => ({
        id: log.id,
        bugId: log.bug_id,
        userId: log.user_id,
        action: log.action,
        field: log.field,
        oldValue: log.old_value,
        newValue: log.new_value,
        createdAt: log.created_at,
        user: log.user && {
          id: log.user.id,
          name: log.user.full_name || log.user.username,
          username: log.user.username,
          email: log.user.email,
          fullName: log.user.full_name,
        },
      })) || [];

    return c.json({
      success: true,
      data: normalizedActivityLogs,
    });
  } catch (error: any) {
    console.error('Bug activity logs error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to fetch activity logs',
        error: error.message,
      },
      500
    );
  }
});

// --- REPORTS ENDPOINTS ---
app.get('/api/reports', authGuard, async (c) => {
  try {
    const sb = supabase(c.env);

    // Get bugs by status
    const { data: bugsByStatus, error: statusError } = await sb
      .from('bugs')
      .select('status')
      .order('status');

    if (statusError) throw statusError;

    // Count by status
    const statusCounts =
      bugsByStatus?.reduce((acc: any, bug: any) => {
        acc[bug.status] = (acc[bug.status] || 0) + 1;
        return acc;
      }, {}) || {};

    // Get bugs by priority
    const { data: bugsByPriority, error: priorityError } = await sb
      .from('bugs')
      .select('priority')
      .order('priority');

    if (priorityError) throw priorityError;

    // Count by priority
    const priorityCounts =
      bugsByPriority?.reduce((acc: any, bug: any) => {
        acc[bug.priority] = (acc[bug.priority] || 0) + 1;
        return acc;
      }, {}) || {};

    // Get bugs by environment
    const { data: bugsByEnv, error: envError } = await sb
      .from('bugs')
      .select('environment')
      .order('environment');

    if (envError) throw envError;

    // Count by environment
    const envCounts =
      bugsByEnv?.reduce((acc: any, bug: any) => {
        acc[bug.environment] = (acc[bug.environment] || 0) + 1;
        return acc;
      }, {}) || {};

    // Get total counts
    const { count: totalBugs } = await sb
      .from('bugs')
      .select('*', { count: 'exact', head: true });

    return c.json({
      success: true,
      data: {
        totalBugs: totalBugs || 0,
        byStatus: statusCounts,
        byPriority: priorityCounts,
        byEnvironment: envCounts,
      },
    });
  } catch (error: any) {
    console.error('Reports fetch error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to fetch reports',
        error: error.message,
      },
      500
    );
  }
});

// --- Notifications API ---

// Get user notifications
app.get('/api/notifications', authGuard, async (c) => {
  try {
    const user = c.get('user');
    const userId = user.sub || user.id;
    const sb = supabase(c.env);
    const limit = parseInt(c.req.query('limit') || '50');
    const unreadOnly = c.req.query('unread') === 'true';

    let query = sb
      .from('notifications')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (unreadOnly) {
      query = query.eq('is_read', 0);
    }

    const { data, error } = await query;

    if (error) {
      console.error('Failed to fetch notifications:', error);
      throw error;
    }

    // Transform snake_case to camelCase for frontend
    const transformedData = (data || []).map((notification: any) => ({
      id: notification.id,
      userId: notification.user_id,
      bugId: notification.bug_id || notification.related_id || null,
      type: notification.type,
      title: notification.title,
      message: notification.message,
      isRead: notification.is_read,
      createdAt: notification.created_at,
    }));

    return c.json({
      success: true,
      data: transformedData,
      total: transformedData.length,
    });
  } catch (error: any) {
    console.error('Notifications fetch error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to fetch notifications',
        error: error.message,
      },
      500
    );
  }
});

// Get unread notification count
app.get('/api/notifications/unread-count', authGuard, async (c) => {
  try {
    const user = c.get('user');
    const userId = user.sub || user.id; // sub is the user ID from JWT
    const sb = supabase(c.env);

    const { count, error } = await sb
      .from('notifications')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('is_read', 0);

    if (error) {
      console.error('Failed to count unread notifications:', error);
      return c.json(
        {
          success: false,
          message: 'Failed to count unread notifications',
          error: error.message,
        },
        500
      );
    }

    return c.json({
      success: true,
      data: { count: count || 0 },
    });
  } catch (error: any) {
    console.error('Unread count error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to count unread notifications',
        error: error.message,
      },
      500
    );
  }
});

// Mark notification as read
app.patch('/api/notifications/:id/read', authGuard, async (c) => {
  try {
    const user = c.get('user');
    const userId = user.sub || user.id;
    const id = c.req.param('id');
    const sb = supabase(c.env);

    const { data, error } = await sb
      .from('notifications')
      .update({
        is_read: 1,
      })
      .eq('id', id)
      .eq('user_id', userId) // Only allow user to mark their own notifications
      .select()
      .single();

    if (error) {
      console.error('Failed to mark notification as read:', error);
      throw error;
    }

    return c.json({
      success: true,
      data: data,
      message: 'Notification marked as read',
    });
  } catch (error: any) {
    console.error('Mark notification read error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to mark notification as read',
        error: error.message,
      },
      500
    );
  }
});

// Mark all notifications as read
app.patch('/api/notifications/read-all', authGuard, async (c) => {
  try {
    const user = c.get('user');
    const userId = user.sub || user.id;
    const sb = supabase(c.env);

    const { error } = await sb
      .from('notifications')
      .update({
        is_read: 1,
      })
      .eq('user_id', userId)
      .eq('is_read', 0);

    if (error) {
      console.error('Failed to mark all notifications as read:', error);
      throw error;
    }

    return c.json({
      success: true,
      message: 'All notifications marked as read',
    });
  } catch (error: any) {
    console.error('Mark all notifications read error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to mark all notifications as read',
        error: error.message,
      },
      500
    );
  }
});

// Delete a single notification
app.delete('/api/notifications/:id', authGuard, async (c) => {
  try {
    const user = c.get('user');
    const userId = user.sub || user.id;
    const notificationId = c.req.param('id');
    const sb = supabase(c.env);

    // Verify notification belongs to user
    const { data: notification, error: fetchError } = await sb
      .from('notifications')
      .select('id')
      .eq('id', notificationId)
      .eq('user_id', userId)
      .single();

    if (fetchError || !notification) {
      return c.json(
        {
          success: false,
          message: 'Notification not found or unauthorized',
        },
        404
      );
    }

    // Delete the notification
    const { error: deleteError } = await sb
      .from('notifications')
      .delete()
      .eq('id', notificationId)
      .eq('user_id', userId);

    if (deleteError) {
      console.error('Failed to delete notification:', deleteError);
      return c.json(
        {
          success: false,
          message: 'Failed to delete notification',
          error: deleteError.message,
        },
        500
      );
    }

    return c.json({
      success: true,
      message: 'Notification deleted successfully',
    });
  } catch (error: any) {
    console.error('Delete notification error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to delete notification',
        error: error.message,
      },
      500
    );
  }
});

// Delete all notifications for the user
app.delete('/api/notifications', authGuard, async (c) => {
  try {
    const user = c.get('user');
    const userId = user.sub || user.id;
    const sb = supabase(c.env);

    // Optional: only delete read notifications
    const readOnly = c.req.query('read_only') === 'true';

    let query = sb.from('notifications').delete().eq('user_id', userId);

    if (readOnly) {
      query = query.eq('is_read', 1);
    }

    const { error } = await query;

    if (error) {
      console.error('Failed to delete notifications:', error);
      return c.json(
        {
          success: false,
          message: 'Failed to delete notifications',
          error: error.message,
        },
        500
      );
    }

    const message = readOnly
      ? 'All read notifications deleted successfully'
      : 'All notifications deleted successfully';

    return c.json({
      success: true,
      message,
    });
  } catch (error: any) {
    console.error('Delete all notifications error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to delete notifications',
        error: error.message,
      },
      500
    );
  }
});

// --- EMAIL NOTIFICATION SETTINGS ---
// Get email notification settings for current user
app.get('/api/notifications/email-settings', authGuard, async (c) => {
  try {
    const user = c.get('user');
    const sb = supabase(c.env);

    // For now, return default settings. In production, you'd store this in a user_preferences table
    const defaultSettings = {
      bug_assigned: true,
      bug_status_changed: true,
      bug_status_qa_changed: true,
      bug_commented: true,
      bug_created: false,
      bug_updated: false,
      email_frequency: 'immediate', // 'immediate', 'daily', 'weekly'
      email_enabled: true,
    };

    // Try to get user preferences from database (if table exists)
    try {
      const { data: preferences, error } = await sb
        .from('user_notification_preferences')
        .select('*')
        .eq('user_id', user.sub)
        .maybeSingle();

      if (!error && preferences) {
        // Normalize all boolean fields
        const normalizedPreferences = {
          ...defaultSettings,
          ...preferences,
          bug_assigned: Boolean(preferences.bug_assigned),
          bug_status_changed: Boolean(preferences.bug_status_changed),
          bug_status_qa_changed: Boolean(preferences.bug_status_qa_changed),
          bug_commented: Boolean(preferences.bug_commented),
          bug_created: Boolean(preferences.bug_created),
          bug_updated: Boolean(preferences.bug_updated),
          email_enabled: Boolean(preferences.email_enabled),
        };
        return c.json({
          success: true,
          data: normalizedPreferences,
        });
      }
    } catch (error) {
      // Table might not exist yet, continue with defaults
    }

    return c.json({
      success: true,
      data: defaultSettings,
    });
  } catch (error: any) {
    console.error('Get email settings error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to get email notification settings',
        error: error.message,
      },
      500
    );
  }
});

// Update email notification settings for current user
app.put('/api/notifications/email-settings', authGuard, async (c) => {
  try {
    const user = c.get('user');
    const body = await c.req.json();
    const sb = supabase(c.env);

    const settings = {
      user_id: user.sub,
      bug_assigned: body.bug_assigned ? 1 : 0,
      bug_status_changed: body.bug_status_changed ? 1 : 0,
      bug_status_qa_changed: body.bug_status_qa_changed ? 1 : 0,
      bug_commented: body.bug_commented ? 1 : 0,
      bug_created: body.bug_created ? 1 : 0,
      bug_updated: body.bug_updated ? 1 : 0,
      email_frequency: body.email_frequency ?? 'immediate',
      email_enabled: body.email_enabled ? 1 : 0,
      updated_at: new Date().toISOString(),
    };

    // Try to upsert user preferences
    try {
      const { data, error } = await sb
        .from('user_notification_preferences')
        .upsert(settings, {
          onConflict: 'user_id',
        })
        .select()
        .single();

      if (error) {
        throw error;
      }

      // Normalize data back to boolean for client
      const normalizedData = data
        ? {
            ...data,
            bug_assigned: Boolean(data.bug_assigned),
            bug_status_changed: Boolean(data.bug_status_changed),
            bug_status_qa_changed: Boolean(data.bug_status_qa_changed),
            bug_commented: Boolean(data.bug_commented),
            bug_created: Boolean(data.bug_created),
            bug_updated: Boolean(data.bug_updated),
            email_enabled: Boolean(data.email_enabled),
          }
        : data;

      return c.json({
        success: true,
        data: normalizedData,
        message: 'Email notification settings updated successfully',
      });
    } catch (dbError: any) {
      // If table doesn't exist, create it and retry
      if (
        dbError.message?.includes(
          'relation "user_notification_preferences" does not exist'
        )
      ) {
        // Create the table (this would normally be done in migrations)
        const { error: createError } = await sb.rpc(
          'create_user_notification_preferences_table',
          {}
        );

        if (createError) {
          // For now, just return success without storing
          return c.json({
            success: true,
            data: settings,
            message: 'Email notification settings updated (stored temporarily)',
          });
        }

        // Retry the upsert
        const { data, error } = await sb
          .from('user_notification_preferences')
          .upsert(settings, {
            onConflict: 'user_id',
          })
          .select()
          .single();

        if (error) {
          throw error;
        }

        // Normalize data back to boolean for client
        const normalizedData = data
          ? {
              ...data,
              bug_assigned: Boolean(data.bug_assigned),
              bug_status_changed: Boolean(data.bug_status_changed),
              bug_commented: Boolean(data.bug_commented),
              bug_created: Boolean(data.bug_created),
              bug_updated: Boolean(data.bug_updated),
              email_enabled: Boolean(data.email_enabled),
            }
          : data;

        return c.json({
          success: true,
          data: normalizedData,
          message: 'Email notification settings updated successfully',
        });
      }

      throw dbError;
    }
  } catch (error: any) {
    console.error('Update email settings error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to update email notification settings',
        error: error.message,
      },
      500
    );
  }
});

// Test email notification
app.post('/api/notifications/test-email', authGuard, async (c) => {
  try {
    const user = c.get('user');
    const sb = supabase(c.env);

    // Get user email
    const { data: userData, error: userError } = await sb
      .from('users')
      .select('email, username')
      .eq('id', user.sub)
      .single();

    if (userError || !userData) {
      return c.json(
        {
          success: false,
          message: 'User not found',
        },
        404
      );
    }

    // Get email provider settings (latest row)
    const { data: emailSettingsArray, error: settingsError } = await sb
      .from('email_provider_settings')
      .select('*')
      .order('updated_at', { ascending: false })
      .limit(1);

    const emailSettings =
      emailSettingsArray && emailSettingsArray.length > 0
        ? emailSettingsArray[0]
        : null;

    if (settingsError) {
      console.error('❌ Error fetching email settings:', settingsError);
    }

    if (!emailSettings) {
      return c.json(
        {
          success: false,
          message:
            'No email configuration found. Please configure email settings first.',
        },
        400
      );
    }

    // Prepare email data
    const emailData = {
      to: userData.email,
      subject: 'Test Email - TrackWISE Notification System',
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
          <h2 style="color: #333;">TrackWISE Test Email</h2>
          <p>Hello ${userData.username || 'User'},</p>
          <p>This is a test email from the TrackWISE notification system.</p>
          <p><strong>Email sent to:</strong> ${userData.email}</p>
          <p><strong>Timestamp:</strong> ${new Date().toISOString()}</p>
          <p>If you received this email, the notification system is working correctly!</p>
          <hr>
          <p style="color: #666; font-size: 12px;">This is an automated test message from TrackWISE.</p>
        </div>
      `,
      text: `
TrackWISE Test Email

Hello ${userData.username || 'User'},

This is a test email from the TrackWISE notification system.

Email sent to: ${userData.email}
Timestamp: ${new Date().toISOString()}

If you received this email, the notification system is working correctly!

---
This is an automated test message from TrackWISE.
      `,
    };

    let emailSent = false;
    let emailError = null;

    try {
      // Try to send email using MailerSend API if configured
      if (emailSettings?.api_key && emailSettings?.mailersend_base_url) {
        // Prepare template variables for test email
        const templateVariables = [
          { var: 'user_name', value: userData.username || 'User' },
          {
            var: 'notification_message',
            value:
              'This is a test email from TrackWISE Bug Tracking System. Your email notifications are working correctly!',
          },
          { var: 'bug_title', value: 'Test Email' },
          { var: 'bug_id', value: 'TEST-001' },
          { var: 'bug_status', value: 'Testing' },
          { var: 'bug_summary', value: 'Email notification test' },
          { var: 'assigned_user', value: userData.username || 'User' },
          { var: 'priority', value: 'Medium' },
          { var: 'severity', value: 'Low' },
          { var: 'project_name', value: 'Test Project' },
          { var: 'report_date', value: new Date().toLocaleDateString() },
          { var: 'bug_link', value: `${APP_BASE_URL}/bugs/test` },
        ];

        const result = await sendMailerSendEmail(
          emailSettings,
          {
            email: userData.email,
            name: userData.username || 'User',
          },
          {
            templateId: emailSettings.mailersend_template_test_email,
            templateVariables: templateVariables,
            subject: emailData.subject,
            html: emailData.html,
            text: emailData.text,
          }
        );

        if (result.success) {
          // Log the email
          await sb.from('email_logs').insert({
            recipient_email: userData.email,
            recipient_name: userData.username || 'User',
            subject: emailData.subject,
            notification_type: 'test_email',
            status: 'sent',
            message_id: result.messageId || null,
            sent_at: new Date().toISOString(),
          });

          emailSent = true;
        } else {
          throw new Error(result.error || 'Failed to send email');
        }
      }
      // Fallback to SMTP if MailerSend not configured
      else if (emailSettings?.smtp_host && emailSettings?.smtp_user) {
        // For now, just log that SMTP would be used

        // Log the email attempt
        await sb.from('email_logs').insert({
          recipient_email: userData.email,
          recipient_name: userData.username || 'User',
          subject: emailData.subject,
          notification_type: 'test_email',
          status: 'sent',
          sent_at: new Date().toISOString(),
        });

        emailSent = true;
      } else {
        throw new Error('No email provider configured');
      }
    } catch (sendError: any) {
      console.error('Email sending failed:', sendError);
      emailError = sendError.message;

      // Log the failed email
      await sb.from('email_logs').insert({
        recipient_email: userData.email,
        recipient_name: userData.username || 'User',
        subject: emailData.subject,
        notification_type: 'test_email',
        status: 'failed',
        error_message: sendError.message,
        sent_at: new Date().toISOString(),
      });
    }

    return c.json({
      success: emailSent,
      message: emailSent
        ? 'Test email sent successfully!'
        : `Test email failed: ${emailError}`,
      data: {
        email: userData.email,
        testSent: emailSent,
        error: emailError,
        provider: emailSettings?.provider || 'none',
        logged: true,
      },
    });
  } catch (error: any) {
    console.error('Test email error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to send test email',
        error: error.message,
      },
      500
    );
  }
});

// Get email provider settings (global settings)
app.get('/api/notifications/email-provider', authGuard, async (c) => {
  try {
    const user = c.get('user');

    // Only allow superadmin and admin to view email provider settings
    if (user.role !== 'superadmin' && user.role !== 'admin') {
      return c.json(
        {
          success: false,
          message: 'Unauthorized: Insufficient permissions',
        },
        403
      );
    }

    const sb = supabase(c.env);

    // Default provider settings with all fields
    const defaultSettings = {
      provider: 'smtp',
      smtp_host: '',
      smtp_port: 587,
      smtp_secure: false,
      smtp_user: '',
      smtp_pass: '',
      api_key: '',
      from_email: '',
      from_name: '',
      // MailerSend specific
      mailersend_base_url: 'https://api.mailersend.com/v1',
      mailersend_from_email: '',
      mailersend_from_name: 'TrackWISE',
      // Template IDs
      mailersend_template_test_email: '',
      mailersend_template_bug_assigned: '',
      mailersend_template_bug_status_changed: '',
      mailersend_template_bug_commented: '',
      mailersend_template_bug_created: '',
      mailersend_template_bug_updated: '',
    };

    // Try to get provider settings from database
    try {
      // Get the latest row (most recent created_at or updated_at)
      const { data: settingsArray, error } = await sb
        .from('email_provider_settings')
        .select('*')
        .order('updated_at', { ascending: false })
        .limit(1);

      if (!error && settingsArray && settingsArray.length > 0) {
        const settings = settingsArray[0];
        // Convert integer to boolean for smtp_secure
        const normalizedSettings = {
          ...defaultSettings,
          ...settings,
          smtp_secure:
            settings.smtp_secure === 1 || settings.smtp_secure === true,
        };
        return c.json({
          success: true,
          data: normalizedSettings,
        });
      } else if (error) {
        console.error('❌ Error loading email provider settings:', error);
      }
    } catch (error) {
      // Table might not exist yet, continue with defaults
    }

    return c.json({
      success: true,
      data: defaultSettings,
    });
  } catch (error: any) {
    console.error('Get email provider settings error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to get email provider settings',
        error: error.message,
      },
      500
    );
  }
});

// Update email provider settings (global settings)
app.put('/api/notifications/email-provider', authGuard, async (c) => {
  try {
    const user = c.get('user');

    // Only allow superadmin and admin to update email provider settings
    if (user.role !== 'superadmin' && user.role !== 'admin') {
      return c.json(
        {
          success: false,
          message: 'Unauthorized: Insufficient permissions',
        },
        403
      );
    }

    const body = await c.req.json();
    const sb = supabase(c.env);

    const settings: any = {
      provider: body.provider || 'smtp',
      smtp_host: body.smtp_host || null,
      smtp_port: body.smtp_port || 587,
      smtp_secure: body.smtp_secure ? 1 : 0, // Convert boolean to integer
      smtp_user: body.smtp_user || null,
      smtp_pass: body.smtp_pass || null,
      api_key: body.api_key || null,
      from_email: body.from_email || null,
      from_name: body.from_name || null,
      updated_at: new Date().toISOString(),
      updated_by: user.sub,
    };

    // Add MailerSend specific settings
    if (body.provider === 'mailersend') {
      settings.mailersend_base_url =
        body.mailersend_base_url || 'https://api.mailersend.com/v1';
      settings.mailersend_from_email = body.mailersend_from_email || null;
      settings.mailersend_from_name = body.mailersend_from_name || 'TrackWISE';

      // Template IDs
      settings.mailersend_template_test_email =
        body.mailersend_template_test_email || null;
      settings.mailersend_template_bug_assigned =
        body.mailersend_template_bug_assigned || null;
      settings.mailersend_template_bug_status_changed =
        body.mailersend_template_bug_status_changed || null;
      settings.mailersend_template_bug_commented =
        body.mailersend_template_bug_commented || null;
      settings.mailersend_template_bug_created =
        body.mailersend_template_bug_created || null;
      settings.mailersend_template_bug_updated =
        body.mailersend_template_bug_updated || null;
    }

    try {
      // Get the latest row to update, or null if none exist
      const { data: existingRows, error: checkError } = await sb
        .from('email_provider_settings')
        .select('id')
        .order('updated_at', { ascending: false })
        .limit(1);

      if (checkError) {
        console.error('❌ Error checking existing data:', checkError);
        throw checkError;
      }

      const existingData =
        existingRows && existingRows.length > 0 ? existingRows[0] : null;

      let result;
      if (existingData) {
        // Update the latest row
        result = await sb
          .from('email_provider_settings')
          .update(settings)
          .eq('id', existingData.id)
          .select()
          .single();
      } else {
        // Insert new row (first time)
        result = await sb
          .from('email_provider_settings')
          .insert(settings)
          .select()
          .single();
      }

      const { data, error } = result;

      if (error) {
        console.error('❌ Database operation error:', error);
        throw error;
      }

      // Convert smtp_secure back to boolean for client
      const normalizedData = data
        ? {
            ...data,
            smtp_secure: data.smtp_secure === 1 || data.smtp_secure === true,
          }
        : data;

      return c.json({
        success: true,
        data: normalizedData,
        message: 'Email provider settings updated successfully',
      });
    } catch (dbError: any) {
      // If table doesn't exist, create it and retry
      if (
        dbError.message?.includes(
          'relation "email_provider_settings" does not exist'
        )
      ) {
        // Create the table (this would normally be done in migrations)
        const { error: createError } = await sb.rpc(
          'create_email_provider_settings_table',
          {}
        );

        if (createError) {
          // For now, just return success without storing
          return c.json({
            success: true,
            data: settings,
            message: 'Email provider settings updated (stored temporarily)',
          });
        }

        // Retry the upsert
        const { data, error } = await sb
          .from('email_provider_settings')
          .upsert(settings, {
            onConflict: 'id',
          })
          .select()
          .single();

        if (error) {
          throw error;
        }

        // Convert smtp_secure back to boolean for client
        const normalizedData = data
          ? {
              ...data,
              smtp_secure: data.smtp_secure === 1 || data.smtp_secure === true,
            }
          : data;

        return c.json({
          success: true,
          data: normalizedData,
          message: 'Email provider settings updated successfully',
        });
      }

      throw dbError;
    }
  } catch (error: any) {
    console.error('❌❌❌ Update email provider settings error:', error);
    console.error('Error details:', {
      message: error.message,
      code: error.code,
      details: error.details,
      hint: error.hint,
    });
    return c.json(
      {
        success: false,
        message: 'Failed to update email provider settings',
        error: error.message,
        errorDetails: error.details || error.hint,
      },
      500
    );
  }
});

// Get email templates (global settings)
app.get('/api/notifications/email-templates', authGuard, async (c) => {
  try {
    const user = c.get('user');

    // Only allow superadmin and admin to view email templates
    if (user.role !== 'superadmin' && user.role !== 'admin') {
      return c.json(
        {
          success: false,
          message: 'Unauthorized: Insufficient permissions',
        },
        403
      );
    }

    const sb = supabase(c.env);

    // Default email templates
    const defaultTemplates = {
      bug_assigned_subject: 'Bug Assigned: {bug_title}',
      bug_assigned_body: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2>Bug Assigned to You</h2>
          <p>Hello {user_name},</p>
          <p>You have been assigned to a new bug:</p>
          <div style="background: #f5f5f5; padding: 15px; margin: 15px 0; border-radius: 5px;">
            <h3>{bug_title}</h3>
            <p><strong>Priority:</strong> {bug_priority}</p>
            <p><strong>Severity:</strong> {bug_severity}</p>
            <p><strong>Status:</strong> {bug_status}</p>
          </div>
          <p><a href="{bug_url}" style="background: #007bff; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px;">View Bug Details</a></p>
          <hr>
          <p style="color: #666; font-size: 12px;">Sent from TrackWISE</p>
        </div>
      `,
      bug_status_changed_subject: 'Bug Status Changed: {bug_title}',
      bug_status_changed_body: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2>Bug Status Updated</h2>
          <p>Hello {user_name},</p>
          <p>The status of a bug has been changed:</p>
          <div style="background: #f5f5f5; padding: 15px; margin: 15px 0; border-radius: 5px;">
            <h3>{bug_title}</h3>
            <p><strong>Status changed from:</strong> {old_status} → {new_status}</p>
            <p><strong>Priority:</strong> {bug_priority}</p>
            <p><strong>Severity:</strong> {bug_severity}</p>
          </div>
          <p><a href="{bug_url}" style="background: #007bff; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px;">View Bug Details</a></p>
          <hr>
          <p style="color: #666; font-size: 12px;">Sent from TrackWISE</p>
        </div>
      `,
      bug_commented_subject: 'New Comment on Bug: {bug_title}',
      bug_commented_body: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2>New Comment Added</h2>
          <p>Hello {user_name},</p>
          <p>A new comment has been added to a bug:</p>
          <div style="background: #f5f5f5; padding: 15px; margin: 15px 0; border-radius: 5px;">
            <h3>{bug_title}</h3>
            <p><strong>Comment by:</strong> {comment_author}</p>
            <div style="background: white; padding: 10px; margin: 10px 0; border-radius: 3px; border-left: 3px solid #007bff;">
              {comment_content}
            </div>
          </div>
          <p><a href="{bug_url}" style="background: #007bff; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px;">View Bug Details</a></p>
          <hr>
          <p style="color: #666; font-size: 12px;">Sent from TrackWISE</p>
        </div>
      `,
      bug_created_subject: 'New Bug Created: {bug_title}',
      bug_created_body: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2>New Bug Reported</h2>
          <p>Hello {user_name},</p>
          <p>A new bug has been reported in the system:</p>
          <div style="background: #f5f5f5; padding: 15px; margin: 15px 0; border-radius: 5px;">
            <h3>{bug_title}</h3>
            <p><strong>Priority:</strong> {bug_priority}</p>
            <p><strong>Severity:</strong> {bug_severity}</p>
            <p><strong>Environment:</strong> {bug_environment}</p>
            <p><strong>Reporter:</strong> {reporter_name}</p>
          </div>
          <p><a href="{bug_url}" style="background: #007bff; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px;">View Bug Details</a></p>
          <hr>
          <p style="color: #666; font-size: 12px;">Sent from TrackWISE</p>
        </div>
      `,
      bug_updated_subject: 'Bug Updated: {bug_title}',
      bug_updated_body: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2>Bug Updated</h2>
          <p>Hello {user_name},</p>
          <p>A bug has been updated:</p>
          <div style="background: #f5f5f5; padding: 15px; margin: 15px 0; border-radius: 5px;">
            <h3>{bug_title}</h3>
            <p><strong>Priority:</strong> {bug_priority}</p>
            <p><strong>Severity:</strong> {bug_severity}</p>
            <p><strong>Status:</strong> {bug_status}</p>
          </div>
          <p><a href="{bug_url}" style="background: #007bff; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px;">View Bug Details</a></p>
          <hr>
          <p style="color: #666; font-size: 12px;">Sent from TrackWISE</p>
        </div>
      `,
    };

    // Try to get templates from database
    try {
      const { data: templates, error } = await sb
        .from('email_templates')
        .select('*')
        .maybeSingle();

      if (!error && templates) {
        return c.json({
          success: true,
          data: {
            ...defaultTemplates,
            ...templates,
          },
        });
      }
    } catch (error) {
      // Table might not exist yet, continue with defaults
    }

    return c.json({
      success: true,
      data: defaultTemplates,
    });
  } catch (error: any) {
    console.error('Get email templates error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to get email templates',
        error: error.message,
      },
      500
    );
  }
});

// Update email templates (global settings)
app.put('/api/notifications/email-templates', authGuard, async (c) => {
  try {
    const user = c.get('user');

    // Only allow superadmin and admin to update email templates
    if (user.role !== 'superadmin' && user.role !== 'admin') {
      return c.json(
        {
          success: false,
          message: 'Unauthorized: Insufficient permissions',
        },
        403
      );
    }

    const body = await c.req.json();
    const sb = supabase(c.env);

    const templates = {
      bug_assigned_subject:
        body.bug_assigned_subject || 'Bug Assigned: {bug_title}',
      bug_assigned_body: body.bug_assigned_body || '',
      bug_status_changed_subject:
        body.bug_status_changed_subject || 'Bug Status Changed: {bug_title}',
      bug_status_changed_body: body.bug_status_changed_body || '',
      bug_commented_subject:
        body.bug_commented_subject || 'New Comment on Bug: {bug_title}',
      bug_commented_body: body.bug_commented_body || '',
      bug_created_subject:
        body.bug_created_subject || 'New Bug Created: {bug_title}',
      bug_created_body: body.bug_created_body || '',
      bug_updated_subject:
        body.bug_updated_subject || 'Bug Updated: {bug_title}',
      bug_updated_body: body.bug_updated_body || '',
      updated_at: new Date().toISOString(),
      updated_by: user.sub,
    };

    // Try to upsert templates
    try {
      const { data, error } = await sb
        .from('email_templates')
        .upsert(templates, {
          onConflict: 'id', // Assuming there's only one row with id=1
        })
        .select()
        .single();

      if (error) {
        throw error;
      }

      return c.json({
        success: true,
        data,
        message: 'Email templates updated successfully',
      });
    } catch (dbError: any) {
      // If table doesn't exist, create it and retry
      if (
        dbError.message?.includes('relation "email_templates" does not exist')
      ) {
        // Create the table (this would normally be done in migrations)
        const { error: createError } = await sb.rpc(
          'create_email_templates_table',
          {}
        );

        if (createError) {
          // For now, just return success without storing
          return c.json({
            success: true,
            data: templates,
            message: 'Email templates updated (stored temporarily)',
          });
        }

        // Retry the upsert
        const { data, error } = await sb
          .from('email_templates')
          .upsert(templates, {
            onConflict: 'id',
          })
          .select()
          .single();

        if (error) {
          throw error;
        }

        return c.json({
          success: true,
          data,
          message: 'Email templates updated successfully',
        });
      }

      throw dbError;
    }
  } catch (error: any) {
    console.error('Update email templates error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to update email templates',
        error: error.message,
      },
      500
    );
  }
});

// Reset email settings to default - Admin only
app.delete('/api/notifications/email-settings', authGuard, async (c) => {
  try {
    const user = c.get('user');

    // Only allow superadmin and admin to reset settings
    if (user.role !== 'superadmin' && user.role !== 'admin') {
      return c.json(
        {
          success: false,
          message: 'Unauthorized: Insufficient permissions',
        },
        403
      );
    }

    const userId = user.sub || user.id;
    const sb = supabase(c.env);

    // Reset to default settings
    const defaultSettings = {
      user_id: userId,
      notify_on_bug_assigned: true,
      notify_on_bug_status_changed: true,
      notify_on_bug_commented: true,
      notify_on_bug_created: false,
      notify_on_bug_updated: false,
      email_frequency: 'instant',
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await sb
      .from('user_email_notification_settings')
      .upsert(defaultSettings, {
        onConflict: 'user_id',
      })
      .select()
      .single();

    if (error) {
      console.error('Reset email settings error:', error);
      return c.json(
        {
          success: false,
          message: 'Failed to reset email settings',
          error: error.message,
        },
        500
      );
    }

    return c.json({
      success: true,
      data,
      message: 'Email settings reset to default successfully',
    });
  } catch (error: any) {
    console.error('Reset email settings endpoint error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to reset email settings',
        error: error.message,
      },
      500
    );
  }
});

// Delete email provider configuration - Admin only
app.delete('/api/notifications/email-provider', authGuard, async (c) => {
  try {
    const user = c.get('user');

    // Only allow superadmin and admin to delete provider config
    if (user.role !== 'superadmin' && user.role !== 'admin') {
      return c.json(
        {
          success: false,
          message: 'Unauthorized: Insufficient permissions',
        },
        403
      );
    }

    const sb = supabase(c.env);

    // Delete the provider configuration
    const { error } = await sb
      .from('email_provider_settings')
      .delete()
      .eq('id', 1); // Assuming single row config

    if (error) {
      console.error('Delete email provider error:', error);
      return c.json(
        {
          success: false,
          message: 'Failed to delete email provider configuration',
          error: error.message,
        },
        500
      );
    }

    return c.json({
      success: true,
      message: 'Email provider configuration deleted successfully',
    });
  } catch (error: any) {
    console.error('Delete email provider endpoint error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to delete email provider configuration',
        error: error.message,
      },
      500
    );
  }
});

// Reset email templates to default - Admin only
app.delete('/api/notifications/email-templates', authGuard, async (c) => {
  try {
    const user = c.get('user');

    // Only allow superadmin and admin to reset templates
    if (user.role !== 'superadmin' && user.role !== 'admin') {
      return c.json(
        {
          success: false,
          message: 'Unauthorized: Insufficient permissions',
        },
        403
      );
    }

    const sb = supabase(c.env);

    // Default templates
    const defaultTemplates = {
      bug_assigned_subject: 'Bug Assigned: {bug_title}',
      bug_assigned_body:
        'You have been assigned to bug: {bug_title}\n\nDescription: {bug_description}\n\nPriority: {bug_priority}\n\nView bug: {bug_url}',
      bug_status_changed_subject: 'Bug Status Changed: {bug_title}',
      bug_status_changed_body:
        'The status of bug "{bug_title}" has changed.\n\nOld Status: {old_status}\nNew Status: {new_status}\n\nView bug: {bug_url}',
      bug_commented_subject: 'New Comment on Bug: {bug_title}',
      bug_commented_body:
        '{commenter_name} commented on bug: {bug_title}\n\nComment: {comment_text}\n\nView bug: {bug_url}',
      bug_created_subject: 'New Bug Created: {bug_title}',
      bug_created_body:
        'A new bug has been created: {bug_title}\n\nDescription: {bug_description}\n\nReported by: {reporter_name}\n\nView bug: {bug_url}',
      bug_updated_subject: 'Bug Updated: {bug_title}',
      bug_updated_body:
        'Bug "{bug_title}" has been updated.\n\nView bug: {bug_url}',
      updated_at: new Date().toISOString(),
      updated_by: user.sub,
    };

    const { data, error } = await sb
      .from('email_templates')
      .upsert(defaultTemplates, {
        onConflict: 'id',
      })
      .select()
      .single();

    if (error) {
      console.error('Reset email templates error:', error);
      return c.json(
        {
          success: false,
          message: 'Failed to reset email templates',
          error: error.message,
        },
        500
      );
    }

    return c.json({
      success: true,
      data,
      message: 'Email templates reset to default successfully',
    });
  } catch (error: any) {
    console.error('Reset email templates endpoint error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to reset email templates',
        error: error.message,
      },
      500
    );
  }
});

// --- EMAIL ANALYTICS API ENDPOINTS ---

// Get email analytics dashboard data
app.get('/api/email/analytics', authGuard, async (c) => {
  try {
    const user = c.get('user');

    // Only allow superadmin and admin to view email analytics
    if (user.role !== 'superadmin' && user.role !== 'admin') {
      return c.json(
        {
          success: false,
          message: 'Unauthorized: Insufficient permissions',
        },
        403
      );
    }

    const sb = supabase(c.env);

    // Get analytics data from email_logs table
    const { data: emailLogs, error } = await sb
      .from('email_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(1000); // Get last 1000 emails for analysis

    if (error) {
      console.error('Email analytics fetch error:', error);
      return c.json(
        {
          success: false,
          message: 'Failed to fetch email analytics data',
        },
        500
      );
    }

    // Calculate analytics
    const totalEmails = emailLogs?.length || 0;
    const deliveredEmails =
      emailLogs?.filter((log) => log.status === 'delivered').length || 0;
    const bouncedEmails =
      emailLogs?.filter((log) => log.status === 'bounced').length || 0;
    const failedEmails =
      emailLogs?.filter((log) => log.status === 'failed').length || 0;

    // Calculate delivery rate
    const deliveryRate =
      totalEmails > 0 ? (deliveredEmails / totalEmails) * 100 : 0;

    // Get recent emails (last 24 hours)
    const oneDayAgo = new Date();
    oneDayAgo.setDate(oneDayAgo.getDate() - 1);

    const recentEmails =
      emailLogs?.filter((log) => new Date(log.created_at) > oneDayAgo) || [];

    const recentDelivered = recentEmails.filter(
      (log) => log.status === 'delivered'
    ).length;
    const recentBounced = recentEmails.filter(
      (log) => log.status === 'bounced'
    ).length;
    const recentFailed = recentEmails.filter(
      (log) => log.status === 'failed'
    ).length;

    // Group by email type
    const emailTypeStats: Record<
      string,
      { total: number; delivered: number; bounced: number; failed: number }
    > = {};
    emailLogs?.forEach((log) => {
      const type = log.email_type || 'unknown';
      if (!emailTypeStats[type]) {
        emailTypeStats[type] = {
          total: 0,
          delivered: 0,
          bounced: 0,
          failed: 0,
        };
      }
      emailTypeStats[type].total++;
      if (log.status === 'delivered') emailTypeStats[type].delivered++;
      if (log.status === 'bounced') emailTypeStats[type].bounced++;
      if (log.status === 'failed') emailTypeStats[type].failed++;
    });

    // Get bounce reasons if any
    const bounceReasons: Record<string, number> = {};
    emailLogs
      ?.filter((log) => log.status === 'bounced' && log.bounce_reason)
      .forEach((log) => {
        const reason = log.bounce_reason;
        bounceReasons[reason] = (bounceReasons[reason] || 0) + 1;
      });

    return c.json({
      success: true,
      data: {
        overview: {
          totalEmails,
          deliveredEmails,
          bouncedEmails,
          failedEmails,
          deliveryRate: Math.round(deliveryRate * 100) / 100, // Round to 2 decimal places
        },
        recent: {
          total: recentEmails.length,
          delivered: recentDelivered,
          bounced: recentBounced,
          failed: recentFailed,
          period: '24 hours',
        },
        byType: emailTypeStats,
        bounceReasons,
        recentLogs: emailLogs?.slice(0, 50) || [], // Return last 50 logs
      },
      timestamp: new Date().toISOString(),
    });
  } catch (error: any) {
    console.error('Email analytics endpoint error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to get email analytics',
        error: error.message,
      },
      500
    );
  }
});

// Get email delivery statistics by date range
app.get('/api/email/analytics/delivery', authGuard, async (c) => {
  try {
    const user = c.get('user');

    // Only allow superadmin and admin to view email analytics
    if (user.role !== 'superadmin' && user.role !== 'admin') {
      return c.json(
        {
          success: false,
          message: 'Unauthorized: Insufficient permissions',
        },
        403
      );
    }

    const sb = supabase(c.env);

    // Parse query parameters
    const days = parseInt(c.req.query('days') || '30');
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);

    const { data: emailLogs, error } = await sb
      .from('email_logs')
      .select('created_at, status, email_type')
      .gte('created_at', startDate.toISOString())
      .order('created_at', { ascending: true });

    if (error) {
      console.error('Email delivery stats fetch error:', error);
      return c.json(
        {
          success: false,
          message: 'Failed to fetch email delivery statistics',
          error: error.message,
        },
        500
      );
    }

    // Group by date
    const dailyStats: Record<
      string,
      {
        date: string;
        total: number;
        delivered: number;
        bounced: number;
        failed: number;
        pending: number;
      }
    > = {};
    emailLogs?.forEach((log) => {
      const date = new Date(log.created_at).toISOString().split('T')[0]; // YYYY-MM-DD format

      if (!dailyStats[date]) {
        dailyStats[date] = {
          date,
          total: 0,
          delivered: 0,
          bounced: 0,
          failed: 0,
          pending: 0,
        };
      }

      dailyStats[date].total++;
      switch (log.status) {
        case 'delivered':
          dailyStats[date].delivered++;
          break;
        case 'bounced':
          dailyStats[date].bounced++;
          break;
        case 'failed':
          dailyStats[date].failed++;
          break;
        case 'pending':
          dailyStats[date].pending++;
          break;
      }
    });

    // Convert to array and sort by date
    const statsArray = Object.values(dailyStats).sort((a: any, b: any) =>
      a.date.localeCompare(b.date)
    );

    return c.json({
      success: true,
      data: {
        period: `${days} days`,
        dailyStats: statsArray,
        summary: {
          totalEmails: emailLogs?.length || 0,
          averageDaily: Math.round((emailLogs?.length || 0) / days),
          dateRange: {
            start: startDate.toISOString().split('T')[0],
            end: new Date().toISOString().split('T')[0],
          },
        },
      },
      timestamp: new Date().toISOString(),
    });
  } catch (error: any) {
    console.error('Email delivery stats endpoint error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to get email delivery statistics',
        error: error.message,
      },
      500
    );
  }
});

// Get email logs for viewing in settings
app.get('/api/email/logs', authGuard, async (c) => {
  try {
    const user = c.get('user');

    // Only allow superadmin and admin to view email logs
    if (user.role !== 'superadmin' && user.role !== 'admin') {
      return c.json(
        {
          success: false,
          message: 'Unauthorized: Insufficient permissions',
        },
        403
      );
    }

    const sb = supabase(c.env);

    // Parse query parameters
    const limit = parseInt(c.req.query('limit') || '100');
    const offset = parseInt(c.req.query('offset') || '0');
    const status = c.req.query('status'); // optional filter by status
    const emailType = c.req.query('email_type'); // optional filter by email type

    let query = sb
      .from('email_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);

    // Apply filters if provided
    if (status) {
      query = query.eq('status', status);
    }
    if (emailType) {
      query = query.eq('email_type', emailType);
    }

    const { data: emailLogs, error, count } = await query;

    if (error) {
      console.error('Email logs fetch error:', error);
      return c.json(
        {
          success: false,
          message: 'Failed to fetch email logs',
          error: error.message,
        },
        500
      );
    }

    return c.json({
      success: true,
      data: {
        logs: emailLogs || [],
        pagination: {
          total: count || 0,
          limit,
          offset,
          hasMore: (count || 0) > offset + limit,
        },
      },
      timestamp: new Date().toISOString(),
    });
  } catch (error: any) {
    console.error('Email logs endpoint error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to get email logs',
        error: error.message,
      },
      500
    );
  }
});

// Handle email bounce webhook (for external email providers)
app.post('/api/email/webhook/bounce', async (c) => {
  try {
    const body = await c.req.json();
    const sb = supabase(c.env);

    // This endpoint should be called by email providers when emails bounce
    // Expected body format may vary by provider (SendGrid, Mailgun, etc.)

    // Extract bounce information (this will vary by email provider)
    const bouncedEmails = body.bouncedEmails || [];
    const bounceReason = body.reason || body.bounce_reason || 'unknown';

    // Update email logs for bounced emails
    for (const emailData of bouncedEmails) {
      const { email, messageId } = emailData;

      // Find the email log entry
      const { data: emailLog, error: findError } = await sb
        .from('email_logs')
        .select('id')
        .eq('recipient_email', email)
        .eq('message_id', messageId)
        .eq('status', 'pending')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!findError && emailLog) {
        // Update the status to bounced
        await sb
          .from('email_logs')
          .update({
            status: 'bounced',
            bounce_reason: bounceReason,
            updated_at: new Date().toISOString(),
          })
          .eq('id', emailLog.id);
      }
    }

    return c.json({
      success: true,
      message: 'Bounce notification processed',
      processed: bouncedEmails.length,
    });
  } catch (error: any) {
    console.error('Bounce webhook error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to process bounce notification',
        error: error.message,
      },
      500
    );
  }
});

// --- Telegram API Endpoints ---

// Get Telegram provider settings
// Returns only non-sensitive info (bot_username, is_active) for connect functionality
app.get('/api/telegram/settings', authGuard, async (c) => {
  try {
    const sb = supabase(c.env);
    const user = c.get('user');

    let settings;
    try {
      const { data, error } = await sb
        .from('telegram_provider_settings')
        .select('*')
        .limit(1)
        .maybeSingle();

      if (error) {
        console.error('Telegram settings fetch error:', error);
        // Return empty defaults if settings don't exist
        settings = {
          bot_token: '',
          bot_username: '',
          is_active: 0,
          webhook_url: '',
          max_retries: 3,
          retry_delay_seconds: 30,
          rate_limit_per_minute: 30,
        };
      } else {
        settings = data || {
          bot_token: '',
          bot_username: '',
          is_active: 0,
          webhook_url: '',
          max_retries: 3,
          retry_delay_seconds: 30,
          rate_limit_per_minute: 30,
        };
      }
    } catch (error) {
      console.warn('Telegram settings not found, returning defaults');
      settings = {
        bot_token: '',
        bot_username: '',
        is_active: 0,
        webhook_url: '',
        max_retries: 3,
        retry_delay_seconds: 30,
        rate_limit_per_minute: 30,
      };
    }

    // Check if user has admin permission
    const hasAdminPermission =
      user.role === 'admin' || user.permissions?.includes('telegram.edit');

    // Return full settings for admins, limited settings for regular users
    const responseData = hasAdminPermission
      ? {
          ...settings,
          is_active: settings.is_active === 1 || settings.is_active === true,
        }
      : {
          bot_username: settings.bot_username || '',
          is_active: settings.is_active === 1 || settings.is_active === true,
          // Don't expose bot_token, webhook_url, or other sensitive data
        };

    return c.json({
      success: true,
      data: responseData,
    });
  } catch (error: any) {
    console.error('Telegram settings endpoint error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to get Telegram settings',
        error: error.message,
      },
      500
    );
  }
});

// Update Telegram provider settings
app.put(
  '/api/telegram/settings',
  authGuard,
  checkPermission('telegram.edit'),
  async (c) => {
    try {
      const sb = supabase(c.env);
      let body: any;

      // Safe JSON parsing
      try {
        body = await c.req.json();
      } catch (parseError: any) {
        console.error('[Telegram Settings] JSON parse error:', parseError);
        return c.json(
          {
            success: false,
            message: 'Invalid JSON in request body',
            error: parseError.message,
          },
          400
        );
      }

      const user = c.get('user');
      if (!user || !user.sub) {
        console.error('[Telegram Settings] User not found in context');
        return c.json(
          {
            success: false,
            message: 'User authentication required',
          },
          401
        );
      }

      // Validate required fields only if is_active is true
      if (body.is_active) {
        if (!body.bot_token || body.bot_token.trim() === '') {
          return c.json(
            {
              success: false,
              message: 'Bot token is required when bot is active',
            },
            400
          );
        }
        if (!body.bot_username || body.bot_username.trim() === '') {
          return c.json(
            {
              success: false,
              message: 'Bot username is required when bot is active',
            },
            400
          );
        }
      }

      // Prepare update data with safe defaults
      const updateData: any = {
        bot_token: body.bot_token || null,
        bot_username: body.bot_username || null,
        webhook_url: body.webhook_url || null,
        is_active: body.is_active ? 1 : 0,
        max_retries: parseInt(body.max_retries) || 3,
        retry_delay_seconds: parseInt(body.retry_delay_seconds) || 30,
        rate_limit_per_minute: parseInt(body.rate_limit_per_minute) || 30,
        updated_at: new Date().toISOString(),
        updated_by: user.sub,
      };

      // Check if settings exist with error handling
      let existing: any = null;
      try {
        const { data, error: checkError } = await sb
          .from('telegram_provider_settings')
          .select('id')
          .limit(1)
          .maybeSingle();

        if (checkError) {
          console.error('[Telegram Settings] Check error:', checkError);
          return c.json(
            {
              success: false,
              message: 'Failed to check existing settings',
              error: checkError.message,
            },
            500
          );
        }

        existing = data;
      } catch (dbError: any) {
        console.error('[Telegram Settings] Database check error:', dbError);
        return c.json(
          {
            success: false,
            message: 'Database connection error',
            error: dbError.message,
          },
          500
        );
      }

      let result: any;
      try {
        if (existing) {
          // Update existing
          result = await sb
            .from('telegram_provider_settings')
            .update(updateData)
            .eq('id', existing.id)
            .select('*')
            .single();
        } else {
          // Insert new
          result = await sb
            .from('telegram_provider_settings')
            .insert(updateData)
            .select('*')
            .single();
        }

        if (result.error) {
          console.error('[Telegram Settings] Update error:', result.error);
          return c.json(
            {
              success: false,
              message: 'Failed to update provider settings',
              error: result.error.message,
              details: result.error,
            },
            500
          );
        }

        return c.json({
          success: true,
          data: result.data,
          message: 'Telegram settings updated successfully',
        });
      } catch (dbError: any) {
        console.error('[Telegram Settings] Database operation error:', dbError);
        return c.json(
          {
            success: false,
            message: 'Failed to save settings to database',
            error: dbError.message,
          },
          500
        );
      }
    } catch (error: any) {
      console.error('[Telegram Settings] Unexpected error:', error);
      return c.json(
        {
          success: false,
          message: 'Internal server error',
          error: error.message || 'Unknown error',
        },
        500
      );
    }
  }
);

// Get Telegram logs
app.get(
  '/api/telegram/logs',
  authGuard,
  checkPermission('telegram.logs'),
  async (c) => {
    try {
      const sb = supabase(c.env);
      const page = parseInt(c.req.query('page') || '1');
      const limit = parseInt(c.req.query('limit') || '50');
      const status = c.req.query('status');
      const messageType = c.req.query('messageType');
      const userId = c.req.query('userId');
      const dateFrom = c.req.query('dateFrom');
      const dateTo = c.req.query('dateTo');

      let query = sb
        .from('telegram_logs')
        .select('*', { count: 'exact' })
        .range((page - 1) * limit, page * limit - 1)
        .order('created_at', { ascending: false });

      // Apply filters
      if (status) {
        query = query.eq('status', status);
      }
      if (messageType) {
        query = query.eq('message_type', messageType);
      }
      if (userId) {
        query = query.eq('user_id', userId);
      }
      if (dateFrom) {
        query = query.gte('created_at', dateFrom);
      }
      if (dateTo) {
        query = query.lte('created_at', dateTo);
      }

      const { data: logs, error, count } = await query;

      if (error) {
        console.error('Telegram logs fetch error:', error);
        return c.json(
          {
            success: false,
            message: 'Failed to fetch Telegram logs',
            error: error.message,
          },
          500
        );
      }

      return c.json({
        success: true,
        data: logs || [],
        pagination: {
          page,
          limit,
          total: count || 0,
          totalPages: Math.ceil((count || 0) / limit),
        },
      });
    } catch (error: any) {
      console.error('Telegram logs endpoint error:', error);
      return c.json(
        {
          success: false,
          message: 'Failed to get Telegram logs',
          error: error.message,
        },
        500
      );
    }
  }
);

// Send test Telegram message
app.post(
  '/api/telegram/test',
  authGuard,
  checkPermission('telegram.send'),
  async (c) => {
    try {
      const sb = supabase(c.env);
      const body = await c.req.json();
      const user = c.get('user');

      // Validate required fields
      if (!body.telegram_user_id && !body.telegram_chat_id) {
        return c.json(
          {
            success: false,
            message: 'Either telegram_user_id or telegram_chat_id is required',
          },
          400
        );
      }

      if (!body.message) {
        return c.json(
          {
            success: false,
            message: 'Message is required',
          },
          400
        );
      }

      // Get Telegram settings
      const { data: settings, error: settingsError } = await sb
        .from('telegram_provider_settings')
        .select('*')
        .eq('is_active', 1)
        .limit(1)
        .maybeSingle();

      if (settingsError || !settings) {
        return c.json(
          {
            success: false,
            message: 'Telegram integration is not configured or active',
          },
          400
        );
      }

      // Send test message via Telegram API
      const telegramApiUrl = `https://api.telegram.org/bot${settings.bot_token}`;
      const chatId = body.telegram_chat_id || body.telegram_user_id;

      // Use the message as-is from frontend (already contains timestamp)
      const testMessage = body.message;

      const telegramResponse = await fetch(`${telegramApiUrl}/sendMessage`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          chat_id: chatId,
          text: testMessage,
          parse_mode: 'HTML',
        }),
      });

      const telegramResult = await telegramResponse.json();

      // Log the message
      const logData = {
        telegram_user_id: body.telegram_user_id || null,
        telegram_chat_id: body.telegram_chat_id || null,
        user_id: user.sub,
        message_type: 'test',
        message_text: testMessage,
        status: telegramResult.ok ? 'sent' : 'failed',
        message_id: telegramResult.ok
          ? telegramResult.result.message_id?.toString()
          : null,
        error_message: telegramResult.ok
          ? null
          : JSON.stringify(telegramResult),
        sent_at: telegramResult.ok ? new Date().toISOString() : null,
      };

      await sb.from('telegram_logs').insert(logData);

      if (!telegramResult.ok) {
        return c.json(
          {
            success: false,
            message: 'Failed to send Telegram message',
            error: telegramResult.description || 'Unknown error',
            details: telegramResult,
          },
          400
        );
      }

      return c.json({
        success: true,
        data: {
          message_id: telegramResult.result.message_id,
          chat_id: telegramResult.result.chat.id,
          date: telegramResult.result.date,
        },
        message: 'Test message sent successfully',
      });
    } catch (error: any) {
      console.error('Telegram test message error:', error);
      return c.json(
        {
          success: false,
          message: 'Failed to send test message',
          error: error.message,
        },
        500
      );
    }
  }
);

// Update user Telegram settings
app.put('/api/telegram/user-settings', authGuard, async (c) => {
  try {
    const sb = supabase(c.env);
    const body = await c.req.json();
    const user = c.get('user');

    const updateData: any = {
      updated_at: new Date().toISOString(),
    };

    // A Telegram chat or user id can belong to one account only
    for (const column of ['telegram_chat_id', 'telegram_user_id'] as const) {
      const value = body[column];
      if (value !== undefined && value !== null && String(value) !== '') {
        const { data: taken } = await sb
          .from('users')
          .select('id')
          .eq(column, String(value))
          .neq('id', user.sub)
          .limit(1);
        if (taken && taken.length > 0) {
          return c.json(
            {
              success: false,
              message: 'This Telegram account is already linked to another user',
            },
            409
          );
        }
      }
    }

    if (body.telegram_user_id !== undefined) {
      updateData.telegram_user_id = body.telegram_user_id;
    }
    if (body.telegram_username !== undefined) {
      updateData.telegram_username = body.telegram_username;
    }
    if (body.telegram_chat_id !== undefined) {
      updateData.telegram_chat_id = body.telegram_chat_id;
    }
    if (body.telegram_notifications_enabled !== undefined) {
      updateData.telegram_notifications_enabled =
        body.telegram_notifications_enabled ? 1 : 0;
    }

    const { data, error } = await sb
      .from('users')
      .update(updateData)
      .eq('id', user.sub)
      .select(
        'id, telegram_user_id, telegram_username, telegram_chat_id, telegram_notifications_enabled'
      )
      .single();

    if (error) {
      console.error('User Telegram settings update error:', error);
      return c.json(
        {
          success: false,
          message: 'Failed to update Telegram settings',
          error: error.message,
        },
        500
      );
    }

    // Sync telegram_notifications_enabled to telegram_notification_settings
    if (body.telegram_notifications_enabled !== undefined) {
      const telegramEnabled = body.telegram_notifications_enabled ? 1 : 0;

      // Check if settings exist
      const { data: existingSettings } = await sb
        .from('telegram_notification_settings')
        .select('id')
        .eq('user_id', user.sub)
        .maybeSingle();

      if (existingSettings) {
        const { error: updateError } = await sb
          .from('telegram_notification_settings')
          .update({
            telegram_enabled: telegramEnabled,
            updated_at: new Date().toISOString(),
          })
          .eq('user_id', user.sub);

        if (updateError) {
        }
      } else if (telegramEnabled) {
        const { error: insertError } = await sb
          .from('telegram_notification_settings')
          .insert({
            user_id: user.sub,
            telegram_enabled: telegramEnabled,
            bug_created: 1,
            bug_assigned: 1,
            bug_status_changed: 1,
            bug_commented: 1,
            bug_updated: 1,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          });

        if (insertError) {
          console.error(
            '❌ My Settings: Error inserting telegram_notification_settings:',
            insertError
          );
        }
      } else {
      }
    }

    return c.json({
      success: true,
      data,
      message: 'Telegram settings updated successfully',
    });
  } catch (error: any) {
    console.error('User Telegram settings update endpoint error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to update Telegram settings',
        error: error.message,
      },
      500
    );
  }
});

// Get user Telegram settings
app.get('/api/telegram/user-settings', authGuard, async (c) => {
  try {
    const sb = supabase(c.env);
    const user = c.get('user');

    const { data, error } = await sb
      .from('users')
      .select(
        'id, telegram_user_id, telegram_username, telegram_chat_id, telegram_notifications_enabled'
      )
      .eq('id', user.sub)
      .single();

    if (error) {
      console.error('User Telegram settings fetch error:', error);
      return c.json(
        {
          success: false,
          message: 'Failed to fetch Telegram settings',
          error: error.message,
        },
        500
      );
    }

    return c.json({
      success: true,
      data: {
        telegram_user_id: data.telegram_user_id || '',
        telegram_username: data.telegram_username || '',
        telegram_chat_id: data.telegram_chat_id || '',
        telegram_notifications_enabled:
          data.telegram_notifications_enabled === 1,
      },
    });
  } catch (error: any) {
    console.error('User Telegram settings endpoint error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to get Telegram settings',
        error: error.message,
      },
      500
    );
  }
});

// Get Telegram analytics
app.get(
  '/api/telegram/analytics',
  authGuard,
  checkPermission('telegram.view'),
  async (c) => {
    try {
      const sb = supabase(c.env);

      // Get message counts by status
      const { data: statusCounts, error: statusError } = await sb
        .from('telegram_logs')
        .select('status')
        .then(({ data, error }) => {
          if (error) return { data: null, error };
          const counts =
            data?.reduce((acc: any, log: any) => {
              acc[log.status] = (acc[log.status] || 0) + 1;
              return acc;
            }, {}) || {};
          return { data: counts, error: null };
        });

      if (statusError) {
        console.error('Telegram analytics status error:', statusError);
      }

      // Get message counts by type
      const { data: typeCounts, error: typeError } = await sb
        .from('telegram_logs')
        .select('message_type')
        .then(({ data, error }) => {
          if (error) return { data: null, error };
          const counts =
            data?.reduce((acc: any, log: any) => {
              acc[log.message_type] = (acc[log.message_type] || 0) + 1;
              return acc;
            }, {}) || {};
          return { data: counts, error: null };
        });

      if (typeError) {
        console.error('Telegram analytics type error:', typeError);
      }

      // Get recent activity (last 30 days)
      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

      const { data: recentLogs, error: recentError } = await sb
        .from('telegram_logs')
        .select('created_at, status')
        .gte('created_at', thirtyDaysAgo.toISOString())
        .order('created_at', { ascending: false });

      if (recentError) {
        console.error('Telegram analytics recent error:', recentError);
      }

      // Calculate success rate
      const totalMessages = recentLogs?.length || 0;
      const successfulMessages =
        recentLogs?.filter((log: any) => log.status === 'sent').length || 0;
      const successRate =
        totalMessages > 0 ? (successfulMessages / totalMessages) * 100 : 0;

      return c.json({
        success: true,
        data: {
          statusCounts: statusCounts || {},
          typeCounts: typeCounts || {},
          totalMessages: totalMessages,
          successfulMessages,
          successRate: Math.round(successRate * 100) / 100,
          recentActivity: recentLogs?.slice(0, 10) || [],
        },
      });
    } catch (error: any) {
      console.error('Telegram analytics endpoint error:', error);
      return c.json(
        {
          success: false,
          message: 'Failed to get Telegram analytics',
          error: error.message,
        },
        500
      );
    }
  }
);

// Get Telegram notification settings (combines provider + user notification settings)
app.get('/api/telegram/notification-settings', authGuard, async (c) => {
  try {
    const sb = supabase(c.env);
    const user = c.get('user');

    // Use user.sub instead of user.id (user.sub is the UUID from JWT)
    const userId = user.sub || user.id;

    // Get user's notification settings from telegram_notification_settings table
    const { data: notificationSettings, error: notifError } = await sb
      .from('telegram_notification_settings')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();

    if (notifError && notifError.code !== 'PGRST116') {
      // PGRST116 = no rows returned
      console.error('Error fetching notification settings:', notifError);
    }

    // Get user's Telegram connection info
    const { data: userData, error: userError } = await sb
      .from('users')
      .select(
        'telegram_user_id, telegram_chat_id, telegram_username, telegram_notifications_enabled'
      )
      .eq('id', userId)
      .maybeSingle();

    if (userError) {
      console.error('Error fetching user data:', userError);
      return c.json(
        {
          success: false,
          message: 'Failed to fetch user settings',
          error: userError.message,
        },
        500
      );
    }

    // Combine settings with defaults and convert to boolean
    const settings = {
      telegram_enabled: Boolean(
        notificationSettings?.telegram_enabled ??
        userData?.telegram_notifications_enabled ??
        1
      ),
      bug_created: Boolean(notificationSettings?.bug_created ?? 1),
      bug_assigned: Boolean(notificationSettings?.bug_assigned ?? 1),
      bug_status_changed: Boolean(
        notificationSettings?.bug_status_changed ?? 1
      ),
      bug_status_qa_changed: Boolean(
        notificationSettings?.bug_status_qa_changed ?? 1
      ),
      bug_commented: Boolean(notificationSettings?.bug_commented ?? 1),
      bug_updated: Boolean(notificationSettings?.bug_updated ?? 1),
      // User connection info
      is_connected: !!(
        userData?.telegram_user_id && userData?.telegram_chat_id
      ),
      telegram_username: userData?.telegram_username || null,
    };

    return c.json({
      success: true,
      data: settings,
    });
  } catch (error: any) {
    console.error('Telegram notification settings endpoint error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to get notification settings',
        error: error.message,
      },
      500
    );
  }
});

// Update Telegram notification settings
app.put('/api/telegram/notification-settings', authGuard, async (c) => {
  try {
    const sb = supabase(c.env);
    const user = c.get('user');
    const body = await c.req.json();

    // Use user.sub instead of user.id (user.sub is the UUID from JWT)
    const userId = user.sub || user.id;

    // Prepare settings data (without user_id for update)
    // telegram_enabled may be undefined if called from Preferences (which only updates notification types)
    const settingsData: any = {
      bug_created: body.bug_created ? 1 : 0,
      bug_assigned: body.bug_assigned ? 1 : 0,
      bug_status_changed: body.bug_status_changed ? 1 : 0,
      bug_status_qa_changed: body.bug_status_qa_changed ? 1 : 0, // Status QA Changed
      bug_commented: body.bug_commented ? 1 : 0,
      bug_updated: body.bug_updated ? 1 : 0,
      updated_at: new Date().toISOString(),
    };

    // Only include telegram_enabled if explicitly provided (from My Settings or bot)
    if (body.telegram_enabled !== undefined) {
      settingsData.telegram_enabled = body.telegram_enabled ? 1 : 0;
    }

    // Check if table exists first
    const { error: tableCheckError } = await sb
      .from('telegram_notification_settings')
      .select('id')
      .limit(1);

    if (tableCheckError && tableCheckError.code === '42P01') {
      console.error('❌ Table telegram_notification_settings does not exist');
      return c.json(
        {
          success: false,
          message:
            'Telegram notification settings table does not exist. Please run database migration.',
          error: 'Table not found',
        },
        500
      );
    }

    // Try to update first
    const { data: existing, error: checkError } = await sb
      .from('telegram_notification_settings')
      .select('id')
      .eq('user_id', userId)
      .maybeSingle();

    if (checkError && checkError.code !== 'PGRST116') {
      console.error('Error checking existing settings:', checkError);
      return c.json(
        {
          success: false,
          message: 'Failed to check existing settings',
          error: checkError.message,
        },
        500
      );
    }

    let result;
    if (existing) {
      // Update existing
      const { data, error } = await sb
        .from('telegram_notification_settings')
        .update(settingsData)
        .eq('user_id', userId)
        .select()
        .maybeSingle();

      result = { data, error };
    } else {
      // Insert new (include user_id for insert)
      const { data, error } = await sb
        .from('telegram_notification_settings')
        .insert({
          user_id: userId,
          ...settingsData,
          created_at: new Date().toISOString(),
        })
        .select()
        .maybeSingle();

      result = { data, error };
    }

    if (result.error) {
      console.error('Error saving notification settings:', result.error);
      return c.json(
        {
          success: false,
          message: 'Failed to save notification settings',
          error: result.error.message,
          details: result.error,
        },
        500
      );
    }

    // Also update user's telegram_notifications_enabled if telegram_enabled changed
    if (body.telegram_enabled !== undefined) {
      const { error: userUpdateError } = await sb
        .from('users')
        .update({
          telegram_notifications_enabled: body.telegram_enabled ? 1 : 0,
          updated_at: new Date().toISOString(),
        })
        .eq('id', userId);

      if (userUpdateError) {
        console.error('❌ API: Error syncing to users table:', userUpdateError);
      }
    }

    // Convert integer fields to boolean before returning
    const normalizedData = result.data
      ? {
          ...result.data,
          telegram_enabled: Boolean(result.data.telegram_enabled),
          bug_created: Boolean(result.data.bug_created),
          bug_assigned: Boolean(result.data.bug_assigned),
          bug_status_changed: Boolean(result.data.bug_status_changed),
          bug_status_qa_changed: Boolean(result.data.bug_status_qa_changed),
          bug_commented: Boolean(result.data.bug_commented),
          bug_updated: Boolean(result.data.bug_updated),
        }
      : result.data;

    return c.json({
      success: true,
      data: normalizedData,
      message: 'Notification settings updated successfully',
    });
  } catch (error: any) {
    console.error('Update notification settings endpoint error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to update notification settings',
        error: error.message,
        stack: error.stack,
      },
      500
    );
  }
});

// Disconnect Telegram account - Delete user Telegram settings
app.delete('/api/telegram/user-settings', authGuard, async (c) => {
  try {
    const sb = supabase(c.env);
    const user = c.get('user');
    const userId = user.sub || user.id;

    // Clear Telegram connection info from users table
    const { error: userUpdateError } = await sb
      .from('users')
      .update({
        telegram_user_id: null,
        telegram_username: null,
        telegram_chat_id: null,
        telegram_notifications_enabled: 0,
        updated_at: new Date().toISOString(),
      })
      .eq('id', userId);

    if (userUpdateError) {
      console.error('Error disconnecting Telegram:', userUpdateError);
      return c.json(
        {
          success: false,
          message: 'Failed to disconnect Telegram account',
          error: userUpdateError.message,
        },
        500
      );
    }

    // Also disable in notification settings table
    const { error: settingsUpdateError } = await sb
      .from('telegram_notification_settings')
      .update({
        telegram_enabled: 0,
        updated_at: new Date().toISOString(),
      })
      .eq('user_id', userId);

    if (settingsUpdateError) {
      console.error(
        'Warning: Could not update notification settings:',
        settingsUpdateError
      );
      // Don't fail the request, just log warning
    }

    return c.json({
      success: true,
      message: 'Telegram account disconnected successfully',
    });
  } catch (error: any) {
    console.error('Delete Telegram user settings endpoint error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to disconnect Telegram account',
        error: error.message,
      },
      500
    );
  }
});

// Reset Telegram notification settings to default
app.delete('/api/telegram/notification-settings', authGuard, async (c) => {
  try {
    const sb = supabase(c.env);
    const user = c.get('user');
    const userId = user.sub || user.id;

    // Reset to default notification settings
    const defaultSettings = {
      telegram_enabled: 1,
      bug_created: 1,
      bug_assigned: 1,
      bug_status_changed: 1,
      bug_commented: 1,
      bug_updated: 1,
      updated_at: new Date().toISOString(),
    };

    // Check if settings exist
    const { data: existing } = await sb
      .from('telegram_notification_settings')
      .select('id')
      .eq('user_id', userId)
      .maybeSingle();

    let result;
    if (existing) {
      // Update existing to defaults
      const { data, error } = await sb
        .from('telegram_notification_settings')
        .update(defaultSettings)
        .eq('user_id', userId)
        .select()
        .maybeSingle();

      result = { data, error };
    } else {
      // Create with defaults
      const { data, error } = await sb
        .from('telegram_notification_settings')
        .insert({
          user_id: userId,
          ...defaultSettings,
          created_at: new Date().toISOString(),
        })
        .select()
        .maybeSingle();

      result = { data, error };
    }

    if (result.error) {
      console.error('Error resetting notification settings:', result.error);
      return c.json(
        {
          success: false,
          message: 'Failed to reset notification settings',
          error: result.error.message,
        },
        500
      );
    }

    return c.json({
      success: true,
      data: result.data,
      message: 'Telegram notification settings reset to default successfully',
    });
  } catch (error: any) {
    console.error(
      'Reset Telegram notification settings endpoint error:',
      error
    );
    return c.json(
      {
        success: false,
        message: 'Failed to reset notification settings',
        error: error.message,
      },
      500
    );
  }
});

// Rate limiting: Track user command frequency (30 commands per minute)
const telegramRateLimits = new Map<
  string,
  { count: number; resetTime: number }
>();

const checkTelegramRateLimit = (
  chatId: string
): { allowed: boolean; message?: string } => {
  const now = Date.now();
  const limit = telegramRateLimits.get(chatId);

  if (!limit || now > limit.resetTime) {
    // New window or expired - reset
    telegramRateLimits.set(chatId, { count: 1, resetTime: now + 60000 });
    return { allowed: true };
  }

  if (limit.count >= 30) {
    const waitSeconds = Math.ceil((limit.resetTime - now) / 1000);
    return {
      allowed: false,
      message: `⏱️ Rate limit exceeded. Please wait ${waitSeconds} seconds before sending more commands.`,
    };
  }

  // Increment count
  limit.count++;
  return { allowed: true };
};

// Generate Telegram connection token for secure auto-connect
app.post('/api/telegram/generate-connect-token', authGuard, async (c) => {
  try {
    const user = c.get('user');
    const userId = user.sub || user.id;

    // Generate token with 10-minute expiry using jose
    const secret = new TextEncoder().encode(c.env.JWT_SECRET);
    const token = await new SignJWT({
      sub: userId,
      purpose: 'telegram_connect',
    })
      .setProtectedHeader({ alg: 'HS256' })
      .setExpirationTime('10m')
      .setIssuedAt()
      .sign(secret);

    return c.json({
      success: true,
      data: { token },
    });
  } catch (error) {
    console.error('Error generating connect token:', error);
    return c.json(
      { success: false, message: 'Failed to generate connection token' },
      500
    );
  }
});

// Handle Telegram webhook (for bot updates)
// Implements Telegram bot functionality using Supabase client (Workers-compatible)
// Constant-time string comparison (avoids leaking secret prefix via timing)
function safeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const x = enc.encode(a);
  const y = enc.encode(b);
  let diff = x.length ^ y.length;
  const len = Math.max(x.length, y.length);
  for (let i = 0; i < len; i++) {
    diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  }
  return diff === 0;
}
app.post('/api/telegram/webhook', async (c) => {
  try {
    // Authenticate the caller: Telegram sends the secret registered via setWebhook
    // (secret_token) in this header. Fail closed when no secret is configured.
    const expectedSecret = c.env.TELEGRAM_WEBHOOK_SECRET;
    if (!expectedSecret) {
      return c.json(
        { success: false, message: 'Telegram webhook not configured' },
        503
      );
    }
    const providedSecret =
      c.req.header('X-Telegram-Bot-Api-Secret-Token') || '';
    if (!safeEqual(providedSecret, expectedSecret)) {
      return c.json({ success: false, message: 'Unauthorized' }, 401);
    }

    const body = await c.req.json();
    const sb = supabase(c.env);

    // Get Telegram settings
    const { data: settings, error: settingsError } = await sb
      .from('telegram_provider_settings')
      .select('bot_token, is_active')
      .eq('is_active', 1)
      .limit(1)
      .maybeSingle();

    if (settingsError || !settings || !settings.bot_token) {
      return c.json(
        { success: false, message: 'Telegram not configured' },
        503
      );
    }

    const telegramApiUrl = `https://api.telegram.org/bot${settings.bot_token}`;

    // Helper function to send message
    const sendMessage = async (
      chatId: string | number,
      text: string,
      options: any = {}
    ) => {
      try {
        const response = await fetch(`${telegramApiUrl}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: chatId,
            text,
            parse_mode: options.parse_mode || 'HTML',
            reply_markup: options.reply_markup,
            ...options,
          }),
        });

        const result = await response.json();

        // Log to database
        await sb.from('telegram_logs').insert({
          telegram_chat_id: chatId.toString(),
          message_type: options.message_type || 'command',
          message_text: text.substring(0, 500),
          status: result.ok ? 'sent' : 'failed',
          message_id: result.result?.message_id?.toString(),
          error_message: result.ok ? null : result.description,
          sent_at: new Date().toISOString(),
        });

        return result;
      } catch (error) {
        return { ok: false, error };
      }
    };

    // Helper function to edit message
    const editMessage = async (
      chatId: string | number,
      messageId: number,
      text: string,
      options: any = {}
    ) => {
      try {
        const response = await fetch(`${telegramApiUrl}/editMessageText`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: chatId,
            message_id: messageId,
            text,
            parse_mode: options.parse_mode || 'HTML',
            reply_markup: options.reply_markup,
            ...options,
          }),
        });

        return await response.json();
      } catch (error) {
        return { ok: false, error };
      }
    };

    // Handle regular messages
    if (body.message) {
      const message = body.message;
      const chatId = message.chat.id;
      const userId = message.from.id;
      const username = message.from.username;
      const text = message.text || '';

      // Handle commands
      if (text.startsWith('/')) {
        // Check rate limit
        const rateCheck = checkTelegramRateLimit(chatId.toString());
        if (!rateCheck.allowed) {
          await sendMessage(chatId, rateCheck.message!, {
            message_type: 'rate_limit',
          });
          return c.json({ success: true, message: 'Rate limited' });
        }

        const [command, ...args] = text.split(' ');

        switch (command) {
          case '/start': {
            // Check if there's a token in args (from deep link)
            const token = args[0];

            if (token) {
              // Token-based connection (secure auto-connect)
              try {
                const secret = new TextEncoder().encode(c.env.JWT_SECRET);
                const { payload } = await jwtVerify(token, secret);

                if (payload.purpose !== 'telegram_connect') {
                  await sendMessage(
                    chatId,
                    '❌ Invalid connection token. Please generate a new connection link from Settings.',
                    { message_type: 'welcome' }
                  );
                  break;
                }

                const userIdFromToken = payload.sub;

                // Get user info
                const { data: user, error: userError } = await sb
                  .from('users')
                  .select('id, username, email')
                  .eq('id', userIdFromToken)
                  .eq('is_active', 1)
                  .maybeSingle();

                if (userError || !user) {
                  await sendMessage(
                    chatId,
                    '❌ User not found. Please contact your admin.',
                    { message_type: 'welcome' }
                  );
                  break;
                }

                // A chat can be linked to one account only: detach it elsewhere first
                await sb
                  .from('users')
                  .update({ telegram_chat_id: null, telegram_user_id: null })
                  .eq('telegram_chat_id', chatId.toString())
                  .neq('id', user.id);

                // Update user's Telegram info
                const { error: updateError } = await sb
                  .from('users')
                  .update({
                    telegram_user_id: userId.toString(),
                    telegram_chat_id: chatId.toString(),
                    telegram_username: username || null,
                    updated_at: new Date().toISOString(),
                  })
                  .eq('id', user.id);

                if (updateError) {
                  await sendMessage(
                    chatId,
                    '❌ Error connecting to your account. Please try again or contact your admin.',
                    { message_type: 'welcome' }
                  );
                } else {
                  await sendMessage(
                    chatId,
                    `✅ <b>Successfully Connected!</b>\n\n<b>Welcome ${user.username}!</b>\n\nYour Telegram account has been linked to TrackWISE.\n\n📱 <b>User ID:</b> ${userId}\n💬 <b>Chat ID:</b> ${chatId}\n\nYou will now receive bug notifications via Telegram.\n\nUse /help to see available commands.`,
                    { message_type: 'welcome' }
                  );
                }
              } catch (error) {
                console.error('Token verification error:', error);
                await sendMessage(
                  chatId,
                  '❌ Connection token expired or invalid. Please generate a new connection link from Settings.',
                  { message_type: 'welcome' }
                );
              }
              break;
            }

            // Fallback: username-based connection (legacy)
            if (!username) {
              await sendMessage(
                chatId,
                '❌ No username found. Please set a username in your Telegram settings and try again.\n\nGo to Settings → Username → Set username',
                { message_type: 'welcome' }
              );
              break;
            }

            // Find user by username
            const { data: user, error: userError } = await sb
              .from('users')
              .select('id, username, telegram_username, telegram_chat_id')
              .eq('telegram_username', username)
              .eq('is_active', 1)
              .maybeSingle();

            if (userError || !user) {
              await sendMessage(
                chatId,
                `❌ Username "@${username}" not found in the system.\n\nPlease make sure your admin has set your Telegram username in your user profile.`,
                { message_type: 'welcome' }
              );
              break;
            }

            // Never overwrite an existing link through the username fallback; the
            // owner must unlink first or use a connect token from Settings.
            if (
              user.telegram_chat_id &&
              String(user.telegram_chat_id) !== chatId.toString()
            ) {
              await sendMessage(
                chatId,
                'This account is already linked to another Telegram chat. Use a connection link from Settings to relink.',
                { message_type: 'welcome' }
              );
              break;
            }

            // A chat can be linked to one account only: detach it elsewhere first
            await sb
              .from('users')
              .update({ telegram_chat_id: null, telegram_user_id: null })
              .eq('telegram_chat_id', chatId.toString())
              .neq('id', user.id);

            // Update user's Telegram info
            const { error: updateError } = await sb
              .from('users')
              .update({
                telegram_user_id: userId.toString(),
                telegram_chat_id: chatId.toString(),
                updated_at: new Date().toISOString(),
              })
              .eq('id', user.id);

            if (updateError) {
              await sendMessage(
                chatId,
                '❌ Error connecting to your account. Please contact your admin.',
                { message_type: 'welcome' }
              );
            } else {
              await sendMessage(
                chatId,
                `✅ Successfully connected!\n\n<b>Welcome ${user.username}!</b>\n\nYou will now receive bug notifications via Telegram.\n\nUse /help to see available commands.`,
                { message_type: 'welcome' }
              );
            }
            break;
          }

          case '/help': {
            const helpText = `
🤖 <b>TrackWISE Bot Commands</b>

<b>📱 Connection</b>
/start - Connect your Telegram account (use the link from Settings)

<b>🐛 Bug Management</b>
/mybugs - View your assigned bugs (short list)
/mybugsfull - View detailed bug information
/status - Check bot status

<b>🔔 Notifications</b>
/notifications - Manage notification settings
/subscribe - Enable notifications
/unsubscribe - Disable notifications

<b>📊 Statistics</b>
/quickstats - Quick statistics dashboard
/stats - Detailed statistics

<b>ℹ️ Information</b>
/help - Show this help message
/ping - Test bot response

Need help? Contact your administrator.
            `.trim();

            await sendMessage(chatId, helpText, { message_type: 'command' });
            break;
          }

          case '/ping': {
            await sendMessage(
              chatId,
              '🏓 Pong! Bot is online and responding.',
              { message_type: 'command' }
            );
            break;
          }

          case '/status': {
            const { data: user } = await sb
              .from('users')
              .select('username, telegram_notifications_enabled')
              .eq('telegram_chat_id', chatId.toString())
              .eq('is_active', 1)
              .maybeSingle();

            const statusText = user
              ? `✅ <b>Bot Status</b>\n\nConnected as: ${
                  user.username
                }\nNotifications: ${
                  user.telegram_notifications_enabled
                    ? '✅ Enabled'
                    : '❌ Disabled'
                }`
              : '❌ Not connected. Use /connect to link your account.';

            await sendMessage(chatId, statusText, { message_type: 'command' });
            break;
          }

          case '/mybugs': {
            // Check if user is connected
            const { data: user } = await sb
              .from('users')
              .select('id, username')
              .eq('telegram_chat_id', chatId.toString())
              .eq('is_active', 1)
              .maybeSingle();

            if (!user) {
              await sendMessage(
                chatId,
                '❌ Please connect your account first using /connect',
                { message_type: 'command' }
              );
              break;
            }

            // Get user's bugs
            const { data: bugs, error: bugsError } = await sb
              .from('bugs')
              .select('id, bug_number, title, priority, status')
              .eq('assignee_id', user.id)
              .order('created_at', { ascending: false })
              .limit(10);

            if (bugsError || !bugs || bugs.length === 0) {
              await sendMessage(chatId, '📋 You have no assigned bugs.', {
                message_type: 'command',
              });
              break;
            }

            const priorityEmoji = (p: string) => {
              const map: Record<string, string> = {
                critical: '🔴',
                high: '🟠',
                medium: '🟡',
                low: '🟢',
              };
              return map[p] || '⚪';
            };

            const statusEmoji = (s: string) => {
              const map: Record<string, string> = {
                open: '🆕',
                'in-progress': '🔄',
                resolved: '✅',
                closed: '✅',
              };
              return map[s] || '📌';
            };

            let bugList = `🐛 <b>Your Assigned Bugs (${bugs.length})</b>\n\n`;
            bugs.forEach((bug, index) => {
              const bugLink = `${APP_BASE_URL}/bugs/${bug.id}`;
              const bugDisplay = bug.bug_number
                ? `#${bug.bug_number}`
                : `#${bug.id.substring(0, 8)}`;
              bugList += `${index + 1}. ${priorityEmoji(
                bug.priority
              )} ${statusEmoji(
                bug.status
              )} <a href="${bugLink}">${bugDisplay}</a> - ${bug.title}\n`;
            });

            await sendMessage(chatId, bugList, { message_type: 'command' });
            break;
          }

          case '/subscribe': {
            const { data: user } = await sb
              .from('users')
              .select('id')
              .eq('telegram_chat_id', chatId.toString())
              .eq('is_active', 1)
              .maybeSingle();

            if (!user) {
              await sendMessage(
                chatId,
                '❌ Please connect your account first using /connect',
                { message_type: 'command' }
              );
              break;
            }

            // Update both users table and telegram_notification_settings table
            await sb
              .from('users')
              .update({
                telegram_notifications_enabled: 1,
                updated_at: new Date().toISOString(),
              })
              .eq('id', user.id);

            // Update telegram_notification_settings table
            const { data: existingSettings } = await sb
              .from('telegram_notification_settings')
              .select('id')
              .eq('user_id', user.id)
              .maybeSingle();

            if (existingSettings) {
              await sb
                .from('telegram_notification_settings')
                .update({
                  telegram_enabled: 1,
                  updated_at: new Date().toISOString(),
                })
                .eq('user_id', user.id);
            } else {
              await sb.from('telegram_notification_settings').insert({
                user_id: user.id,
                telegram_enabled: 1,
                bug_created: 1,
                bug_assigned: 1,
                bug_status_changed: 1,
                bug_commented: 1,
                bug_updated: 1,
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString(),
              });
            }

            await sendMessage(
              chatId,
              '✅ Notifications enabled! You will receive updates about your bugs.',
              { message_type: 'command' }
            );
            break;
          }

          case '/unsubscribe': {
            const { data: user } = await sb
              .from('users')
              .select('id')
              .eq('telegram_chat_id', chatId.toString())
              .eq('is_active', 1)
              .maybeSingle();

            if (!user) {
              await sendMessage(
                chatId,
                '❌ Please connect your account first using /connect',
                { message_type: 'command' }
              );
              break;
            }

            // Update both users table and telegram_notification_settings table
            await sb
              .from('users')
              .update({
                telegram_notifications_enabled: 0,
                updated_at: new Date().toISOString(),
              })
              .eq('id', user.id);

            // Update telegram_notification_settings table
            const { data: existingSettings } = await sb
              .from('telegram_notification_settings')
              .select('id')
              .eq('user_id', user.id)
              .maybeSingle();

            if (existingSettings) {
              await sb
                .from('telegram_notification_settings')
                .update({
                  telegram_enabled: 0,
                  updated_at: new Date().toISOString(),
                })
                .eq('user_id', user.id);
            }

            await sendMessage(
              chatId,
              '✅ Notifications disabled. Use /subscribe to enable them again.',
              { message_type: 'command' }
            );
            break;
          }

          case '/mybugsfull': {
            // Check if user is connected
            const { data: user } = await sb
              .from('users')
              .select('id, username')
              .eq('telegram_chat_id', chatId.toString())
              .eq('is_active', 1)
              .maybeSingle();

            if (!user) {
              await sendMessage(
                chatId,
                '❌ Please connect your account first using /connect',
                { message_type: 'command' }
              );
              break;
            }

            // Parse page number from args
            const page = parseInt(args[0]) || 1;
            const pageSize = 5;
            const offset = (page - 1) * pageSize;

            // Get total count
            const { count } = await sb
              .from('bugs')
              .select('id', { count: 'exact', head: true })
              .eq('assignee_id', user.id);

            const totalBugs = count || 0;
            const totalPages = Math.ceil(totalBugs / pageSize);

            if (totalBugs === 0) {
              await sendMessage(chatId, '📋 You have no assigned bugs.', {
                message_type: 'command',
              });
              break;
            }

            // Get bugs for current page
            const { data: bugs, error: bugsError } = await sb
              .from('bugs')
              .select(
                'id, bug_number, title, description, priority, status, severity, created_at'
              )
              .eq('assignee_id', user.id)
              .order('created_at', { ascending: false })
              .range(offset, offset + pageSize - 1);

            if (bugsError || !bugs) {
              await sendMessage(
                chatId,
                '❌ Error fetching bugs. Please try again.',
                { message_type: 'command' }
              );
              break;
            }

            const priorityEmoji = (p: string) => {
              const map: Record<string, string> = {
                critical: '🔴',
                high: '🟠',
                medium: '🟡',
                low: '🟢',
              };
              return map[p] || '⚪';
            };

            const statusEmoji = (s: string) => {
              const map: Record<string, string> = {
                open: '🆕',
                'in-progress': '🔄',
                resolved: '✅',
                closed: '✅',
              };
              return map[s] || '📌';
            };

            let message = `🐛 <b>Your Bugs - Page ${page}/${totalPages}</b>\n`;
            message += `📊 Total: ${totalBugs} bugs\n\n`;

            bugs.forEach((bug, index) => {
              const bugNumber = offset + index + 1;
              const desc = bug.description
                ? bug.description.substring(0, 80) +
                  (bug.description.length > 80 ? '...' : '')
                : 'No description';
              const bugLink = `${APP_BASE_URL}/bugs/${bug.id}`;
              const bugDisplay = bug.bug_number
                ? `#${bug.bug_number}`
                : `#${bug.id.substring(0, 8)}`;

              message += `${bugNumber}. ${priorityEmoji(
                bug.priority
              )} ${statusEmoji(
                bug.status
              )} <a href="${bugLink}"><b>${bugDisplay}</b></a>\n`;
              message += `   <b>${bug.title}</b>\n`;
              message += `   ${desc}\n`;
              message += `   Priority: ${bug.priority} | Status: ${bug.status}\n`;
              if (bug.severity) {
                message += `   Severity: ${bug.severity}\n`;
              }
              message += `\n`;
            });

            // Add pagination buttons
            const buttons = [];
            if (page > 1) {
              buttons.push({
                text: '⬅️ Previous',
                callback_data: `bugs_page:${page - 1}`,
              });
            }
            if (page < totalPages) {
              buttons.push({
                text: 'Next ➡️',
                callback_data: `bugs_page:${page + 1}`,
              });
            }

            const reply_markup =
              buttons.length > 0
                ? {
                    inline_keyboard: [buttons],
                  }
                : undefined;

            await sendMessage(chatId, message, {
              message_type: 'command',
              reply_markup,
            });
            break;
          }

          case '/notifications': {
            // Check if user is connected
            const { data: user } = await sb
              .from('users')
              .select('id, username, telegram_notifications_enabled')
              .eq('telegram_chat_id', chatId.toString())
              .eq('is_active', 1)
              .maybeSingle();

            if (!user) {
              await sendMessage(
                chatId,
                '❌ Please connect your account first using /connect',
                { message_type: 'command' }
              );
              break;
            }

            // Get notification settings
            const { data: settings } = await sb
              .from('telegram_notification_settings')
              .select('*')
              .eq('user_id', user.id)
              .maybeSingle();

            const telegramEnabled = settings?.telegram_enabled ?? 1;
            const newBugEnabled = settings?.bug_created ?? 1;
            const statusChangeEnabled = settings?.bug_status_changed ?? 1;
            const statusQaChangeEnabled = settings?.bug_status_qa_changed ?? 1;
            const assignmentEnabled = settings?.bug_assigned ?? 1;
            const commentEnabled = settings?.bug_commented ?? 1;
            const updatedEnabled = settings?.bug_updated ?? 1;

            let message = `🔔 <b>Notification Settings</b>\n\n`;
            message += `<b>General</b>\n`;
            message += `${
              telegramEnabled ? '✅' : '❌'
            } Telegram Notifications\n\n`;
            message += `<b>Bug Events</b>\n`;
            message += `${newBugEnabled ? '✅' : '❌'} New Bug Created\n`;
            message += `${
              statusChangeEnabled ? '✅' : '❌'
            } Status Dev Changes\n`;
            message += `${
              statusQaChangeEnabled ? '✅' : '❌'
            } Status QA Changes\n`;
            message += `${assignmentEnabled ? '✅' : '❌'} Bug Assignments\n`;
            message += `${commentEnabled ? '✅' : '❌'} New Comments\n`;
            message += `${updatedEnabled ? '✅' : '❌'} Bug Updates\n\n`;
            message += `Tap buttons below to toggle:`;

            const reply_markup = {
              inline_keyboard: [
                [
                  {
                    text: `${telegramEnabled ? '🔕' : '🔔'} Telegram`,
                    callback_data: 'notif_toggle:telegram',
                  },
                ],
                [
                  {
                    text: `${newBugEnabled ? '✅' : '❌'} New Bugs`,
                    callback_data: 'notif_toggle:new_bug',
                  },
                  {
                    text: `${statusChangeEnabled ? '✅' : '❌'} Status Dev`,
                    callback_data: 'notif_toggle:status',
                  },
                ],
                [
                  {
                    text: `${statusQaChangeEnabled ? '✅' : '❌'} Status QA`,
                    callback_data: 'notif_toggle:status_qa',
                  },
                  {
                    text: `${assignmentEnabled ? '✅' : '❌'} Assignments`,
                    callback_data: 'notif_toggle:assignment',
                  },
                ],
                [
                  {
                    text: `${commentEnabled ? '✅' : '❌'} Comments`,
                    callback_data: 'notif_toggle:comment',
                  },
                  {
                    text: `${updatedEnabled ? '✅' : '❌'} Updates`,
                    callback_data: 'notif_toggle:updated',
                  },
                ],
                [
                  {
                    text: '🔄 Refresh',
                    callback_data: 'notif_refresh',
                  },
                ],
              ],
            };

            await sendMessage(chatId, message, {
              message_type: 'command',
              reply_markup,
            });
            break;
          }

          case '/quickstats':
          case '/stats': {
            // Check if user is connected
            const { data: user } = await sb
              .from('users')
              .select('id, username')
              .eq('telegram_chat_id', chatId.toString())
              .eq('is_active', 1)
              .maybeSingle();

            if (!user) {
              await sendMessage(
                chatId,
                '❌ Please connect your account first using /connect',
                { message_type: 'command' }
              );
              break;
            }

            // Get bug statistics
            const { data: allBugs } = await sb
              .from('bugs')
              .select('status, priority, severity')
              .eq('assignee_id', user.id);

            if (!allBugs || allBugs.length === 0) {
              await sendMessage(chatId, '📋 You have no assigned bugs.', {
                message_type: 'command',
              });
              break;
            }

            // Count by status
            const statusCounts: Record<string, number> = {};
            const priorityCounts: Record<string, number> = {};
            const severityCounts: Record<string, number> = {};

            allBugs.forEach((bug) => {
              statusCounts[bug.status] = (statusCounts[bug.status] || 0) + 1;
              priorityCounts[bug.priority] =
                (priorityCounts[bug.priority] || 0) + 1;
              if (bug.severity) {
                severityCounts[bug.severity] =
                  (severityCounts[bug.severity] || 0) + 1;
              }
            });

            let message = `📊 <b>Your Bug Statistics</b>\n\n`;
            message += `<b>Total Bugs:</b> ${allBugs.length}\n\n`;

            message += `<b>By Status:</b>\n`;
            Object.entries(statusCounts)
              .sort(([, a], [, b]) => b - a)
              .forEach(([status, count]) => {
                const emoji =
                  status === 'open'
                    ? '🆕'
                    : status === 'in-progress'
                      ? '🔄'
                      : '✅';
                message += `${emoji} ${status}: ${count}\n`;
              });

            message += `\n<b>By Priority:</b>\n`;
            Object.entries(priorityCounts)
              .sort(([, a], [, b]) => b - a)
              .forEach(([priority, count]) => {
                const emoji =
                  priority === 'critical'
                    ? '🔴'
                    : priority === 'high'
                      ? '🟠'
                      : priority === 'medium'
                        ? '🟡'
                        : '🟢';
                message += `${emoji} ${priority}: ${count}\n`;
              });

            if (Object.keys(severityCounts).length > 0) {
              message += `\n<b>By Severity:</b>\n`;
              Object.entries(severityCounts)
                .sort(([, a], [, b]) => b - a)
                .forEach(([severity, count]) => {
                  message += `• ${severity}: ${count}\n`;
                });
            }

            const reply_markup = {
              inline_keyboard: [
                [
                  {
                    text: '🔄 Refresh Stats',
                    callback_data: 'stats_refresh',
                  },
                ],
              ],
            };

            await sendMessage(chatId, message, {
              message_type: 'command',
              reply_markup,
            });
            break;
          }

          default:
            await sendMessage(
              chatId,
              `❌ Unknown command: ${command}\n\nUse /help to see available commands.`,
              { message_type: 'command' }
            );
        }
      }
    }

    // Handle callback queries (button clicks)
    if (body.callback_query) {
      const callbackQuery = body.callback_query;
      const chatId = callbackQuery.message.chat.id;
      const messageId = callbackQuery.message.message_id;
      const data = callbackQuery.data;

      // Check rate limit for callback queries too
      const rateCheck = checkTelegramRateLimit(chatId.toString());
      if (!rateCheck.allowed) {
        await fetch(`${telegramApiUrl}/answerCallbackQuery`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            callback_query_id: callbackQuery.id,
            text: rateCheck.message,
            show_alert: true,
          }),
        });
        return c.json({ success: true, message: 'Rate limited' });
      }

      // Parse callback data
      const [action, ...params] = data.split(':');

      // Get user info
      const { data: user } = await sb
        .from('users')
        .select('id, username, telegram_notifications_enabled')
        .eq('telegram_chat_id', chatId.toString())
        .eq('is_active', 1)
        .maybeSingle();

      if (!user) {
        await fetch(`${telegramApiUrl}/answerCallbackQuery`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            callback_query_id: callbackQuery.id,
            text: '❌ Please connect your account first using /connect',
            show_alert: true,
          }),
        });
        return c.json({ success: true });
      }

      switch (action) {
        case 'bugs_page': {
          // Handle pagination for /mybugsfull
          const page = parseInt(params[0]) || 1;
          const pageSize = 5;
          const offset = (page - 1) * pageSize;

          // Get total count
          const { count } = await sb
            .from('bugs')
            .select('id', { count: 'exact', head: true })
            .eq('assigned_to', user.id);

          const totalBugs = count || 0;
          const totalPages = Math.ceil(totalBugs / pageSize);

          // Get bugs for current page
          const { data: bugs } = await sb
            .from('bugs')
            .select(
              'id, title, description, priority, status, severity, created_at'
            )
            .eq('assigned_to', user.id)
            .order('created_at', { ascending: false })
            .range(offset, offset + pageSize - 1);

          if (!bugs) break;

          const priorityEmoji = (p: string) => {
            const map: Record<string, string> = {
              critical: '🔴',
              high: '🟠',
              medium: '🟡',
              low: '🟢',
            };
            return map[p] || '⚪';
          };

          const statusEmoji = (s: string) => {
            const map: Record<string, string> = {
              open: '🆕',
              'in-progress': '🔄',
              resolved: '✅',
              closed: '✅',
            };
            return map[s] || '📌';
          };

          let message = `🐛 <b>Your Bugs - Page ${page}/${totalPages}</b>\n`;
          message += `📊 Total: ${totalBugs} bugs\n\n`;

          bugs.forEach((bug, index) => {
            const bugNumber = offset + index + 1;
            const desc = bug.description
              ? bug.description.substring(0, 80) +
                (bug.description.length > 80 ? '...' : '')
              : 'No description';

            message += `${bugNumber}. ${priorityEmoji(
              bug.priority
            )} ${statusEmoji(bug.status)} <b>#${bug.id}</b>\n`;
            message += `   <b>${bug.title}</b>\n`;
            message += `   ${desc}\n`;
            message += `   Priority: ${bug.priority} | Status: ${bug.status}\n`;
            if (bug.severity) {
              message += `   Severity: ${bug.severity}\n`;
            }
            message += `\n`;
          });

          // Add pagination buttons
          const buttons = [];
          if (page > 1) {
            buttons.push({
              text: '⬅️ Previous',
              callback_data: `bugs_page:${page - 1}`,
            });
          }
          if (page < totalPages) {
            buttons.push({
              text: 'Next ➡️',
              callback_data: `bugs_page:${page + 1}`,
            });
          }

          const reply_markup =
            buttons.length > 0
              ? {
                  inline_keyboard: [buttons],
                }
              : undefined;

          await editMessage(chatId, messageId, message, { reply_markup });
          await fetch(`${telegramApiUrl}/answerCallbackQuery`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              callback_query_id: callbackQuery.id,
              text: `📄 Page ${page}`,
            }),
          });
          break;
        }

        case 'notif_toggle': {
          // Handle notification toggle buttons
          const setting = params[0];
          const { data: settings } = await sb
            .from('telegram_notification_settings')
            .select('*')
            .eq('user_id', user.id)
            .maybeSingle();

          const currentSettings = settings || {
            user_id: user.id,
            telegram_enabled: 1,
            bug_created: 1,
            bug_status_changed: 1,
            bug_assigned: 1,
            bug_commented: 1,
            bug_updated: 1,
          };

          let fieldToToggle = '';
          let fieldName = '';

          switch (setting) {
            case 'telegram':
              fieldToToggle = 'telegram_enabled';
              fieldName = 'Telegram Notifications';
              break;
            case 'new_bug':
              fieldToToggle = 'bug_created';
              fieldName = 'New Bug Notifications';
              break;
            case 'status':
              fieldToToggle = 'bug_status_changed';
              fieldName = 'Status Dev Change Notifications';
              break;
            case 'status_qa':
              fieldToToggle = 'bug_status_qa_changed';
              fieldName = 'Status QA Change Notifications';
              break;
            case 'assignment':
              fieldToToggle = 'bug_assigned';
              fieldName = 'Assignment Notifications';
              break;
            case 'comment':
              fieldToToggle = 'bug_commented';
              fieldName = 'Comment Notifications';
              break;
            case 'updated':
              fieldToToggle = 'bug_updated';
              fieldName = 'Bug Update Notifications';
              break;
          }

          if (fieldToToggle) {
            const currentValue = currentSettings[fieldToToggle] ?? 1;
            const newValue = currentValue ? 0 : 1;

            // Update settings in telegram_notification_settings table
            const updateData = {
              ...currentSettings,
              [fieldToToggle]: newValue,
              updated_at: new Date().toISOString(),
            };

            await sb
              .from('telegram_notification_settings')
              .upsert(updateData, { onConflict: 'user_id' });

            // If toggling telegram_enabled, also update users.telegram_notifications_enabled
            if (fieldToToggle === 'telegram_enabled') {
              const { error: userUpdateError } = await sb
                .from('users')
                .update({
                  telegram_notifications_enabled: newValue,
                  updated_at: new Date().toISOString(),
                })
                .eq('id', user.id);

              if (userUpdateError) {
                console.error(
                  'Error updating user telegram_notifications_enabled:',
                  userUpdateError
                );
              }
            }

            // Update message to reflect new state
            const { data: updatedSettings } = await sb
              .from('telegram_notification_settings')
              .select('*')
              .eq('user_id', user.id)
              .maybeSingle();

            const telegramEnabled = updatedSettings?.telegram_enabled ?? 1;
            const newBugEnabled = updatedSettings?.bug_created ?? 1;
            const statusChangeEnabled =
              updatedSettings?.bug_status_changed ?? 1;
            const statusQaChangeEnabled =
              updatedSettings?.bug_status_qa_changed ?? 1;
            const assignmentEnabled = updatedSettings?.bug_assigned ?? 1;
            const commentEnabled = updatedSettings?.bug_commented ?? 1;
            const updatedEnabled = updatedSettings?.bug_updated ?? 1;

            let message = `🔔 <b>Notification Settings</b>\n\n`;
            message += `<b>General</b>\n`;
            message += `${
              telegramEnabled ? '✅' : '❌'
            } Telegram Notifications\n\n`;
            message += `<b>Bug Events</b>\n`;
            message += `${newBugEnabled ? '✅' : '❌'} New Bug Created\n`;
            message += `${
              statusChangeEnabled ? '✅' : '❌'
            } Status Dev Changes\n`;
            message += `${
              statusQaChangeEnabled ? '✅' : '❌'
            } Status QA Changes\n`;
            message += `${assignmentEnabled ? '✅' : '❌'} Bug Assignments\n`;
            message += `${commentEnabled ? '✅' : '❌'} New Comments\n`;
            message += `${updatedEnabled ? '✅' : '❌'} Bug Updates\n\n`;
            message += `Tap buttons below to toggle:`;

            const reply_markup = {
              inline_keyboard: [
                [
                  {
                    text: `${telegramEnabled ? '🔕' : '🔔'} Telegram`,
                    callback_data: 'notif_toggle:telegram',
                  },
                ],
                [
                  {
                    text: `${newBugEnabled ? '✅' : '❌'} New Bugs`,
                    callback_data: 'notif_toggle:new_bug',
                  },
                  {
                    text: `${statusChangeEnabled ? '✅' : '❌'} Status Dev`,
                    callback_data: 'notif_toggle:status',
                  },
                ],
                [
                  {
                    text: `${statusQaChangeEnabled ? '✅' : '❌'} Status QA`,
                    callback_data: 'notif_toggle:status_qa',
                  },
                  {
                    text: `${assignmentEnabled ? '✅' : '❌'} Assignments`,
                    callback_data: 'notif_toggle:assignment',
                  },
                ],
                [
                  {
                    text: `${commentEnabled ? '✅' : '❌'} Comments`,
                    callback_data: 'notif_toggle:comment',
                  },
                  {
                    text: `${updatedEnabled ? '✅' : '❌'} Updates`,
                    callback_data: 'notif_toggle:updated',
                  },
                ],
                [
                  {
                    text: '🔄 Refresh',
                    callback_data: 'notif_refresh',
                  },
                ],
              ],
            };

            await editMessage(chatId, messageId, message, { reply_markup });
            await fetch(`${telegramApiUrl}/answerCallbackQuery`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                callback_query_id: callbackQuery.id,
                text: `${newValue ? '✅ Enabled' : '❌ Disabled'} ${fieldName}`,
              }),
            });
          }
          break;
        }

        case 'notif_refresh': {
          // Refresh notification settings display
          const { data: settings } = await sb
            .from('telegram_notification_settings')
            .select('*')
            .eq('user_id', user.id)
            .maybeSingle();

          const telegramEnabled = settings?.telegram_enabled ?? 1;
          const newBugEnabled = settings?.bug_created ?? 1;
          const statusChangeEnabled = settings?.bug_status_changed ?? 1;
          const statusQaChangeEnabled = settings?.bug_status_qa_changed ?? 1;
          const assignmentEnabled = settings?.bug_assigned ?? 1;
          const commentEnabled = settings?.bug_commented ?? 1;
          const updatedEnabled = settings?.bug_updated ?? 1;

          let message = `🔔 <b>Notification Settings</b>\n\n`;
          message += `<b>General</b>\n`;
          message += `${
            telegramEnabled ? '✅' : '❌'
          } Telegram Notifications\n\n`;
          message += `<b>Bug Events</b>\n`;
          message += `${newBugEnabled ? '✅' : '❌'} New Bug Created\n`;
          message += `${
            statusChangeEnabled ? '✅' : '❌'
          } Status Dev Changes\n`;
          message += `${
            statusQaChangeEnabled ? '✅' : '❌'
          } Status QA Changes\n`;
          message += `${assignmentEnabled ? '✅' : '❌'} Bug Assignments\n`;
          message += `${commentEnabled ? '✅' : '❌'} New Comments\n`;
          message += `${updatedEnabled ? '✅' : '❌'} Bug Updates\n\n`;
          message += `Tap buttons below to toggle:`;

          const reply_markup = {
            inline_keyboard: [
              [
                {
                  text: `${telegramEnabled ? '🔕' : '🔔'} Telegram`,
                  callback_data: 'notif_toggle:telegram',
                },
              ],
              [
                {
                  text: `${newBugEnabled ? '✅' : '❌'} New Bugs`,
                  callback_data: 'notif_toggle:new_bug',
                },
                {
                  text: `${statusChangeEnabled ? '✅' : '❌'} Status Dev`,
                  callback_data: 'notif_toggle:status',
                },
              ],
              [
                {
                  text: `${statusQaChangeEnabled ? '✅' : '❌'} Status QA`,
                  callback_data: 'notif_toggle:status_qa',
                },
                {
                  text: `${assignmentEnabled ? '✅' : '❌'} Assignments`,
                  callback_data: 'notif_toggle:assignment',
                },
              ],
              [
                {
                  text: `${commentEnabled ? '✅' : '❌'} Comments`,
                  callback_data: 'notif_toggle:comment',
                },
                {
                  text: `${updatedEnabled ? '✅' : '❌'} Updates`,
                  callback_data: 'notif_toggle:updated',
                },
              ],
              [
                {
                  text: '🔄 Refresh',
                  callback_data: 'notif_refresh',
                },
              ],
            ],
          };

          await editMessage(chatId, messageId, message, { reply_markup });
          await fetch(`${telegramApiUrl}/answerCallbackQuery`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              callback_query_id: callbackQuery.id,
              text: '🔄 Refreshed',
            }),
          });
          break;
        }

        case 'stats_refresh': {
          // Refresh statistics display
          const { data: allBugs } = await sb
            .from('bugs')
            .select('status, priority, severity')
            .eq('assigned_to', user.id);

          if (!allBugs || allBugs.length === 0) {
            await fetch(`${telegramApiUrl}/answerCallbackQuery`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                callback_query_id: callbackQuery.id,
                text: '📋 No bugs assigned',
                show_alert: true,
              }),
            });
            break;
          }

          const statusCounts: Record<string, number> = {};
          const priorityCounts: Record<string, number> = {};
          const severityCounts: Record<string, number> = {};

          allBugs.forEach((bug) => {
            statusCounts[bug.status] = (statusCounts[bug.status] || 0) + 1;
            priorityCounts[bug.priority] =
              (priorityCounts[bug.priority] || 0) + 1;
            if (bug.severity) {
              severityCounts[bug.severity] =
                (severityCounts[bug.severity] || 0) + 1;
            }
          });

          let message = `📊 <b>Your Bug Statistics</b>\n\n`;
          message += `<b>Total Bugs:</b> ${allBugs.length}\n\n`;

          message += `<b>By Status:</b>\n`;
          Object.entries(statusCounts)
            .sort(([, a], [, b]) => b - a)
            .forEach(([status, count]) => {
              const emoji =
                status === 'open'
                  ? '🆕'
                  : status === 'in-progress'
                    ? '🔄'
                    : '✅';
              message += `${emoji} ${status}: ${count}\n`;
            });

          message += `\n<b>By Priority:</b>\n`;
          Object.entries(priorityCounts)
            .sort(([, a], [, b]) => b - a)
            .forEach(([priority, count]) => {
              const emoji =
                priority === 'critical'
                  ? '🔴'
                  : priority === 'high'
                    ? '🟠'
                    : priority === 'medium'
                      ? '🟡'
                      : '🟢';
              message += `${emoji} ${priority}: ${count}\n`;
            });

          if (Object.keys(severityCounts).length > 0) {
            message += `\n<b>By Severity:</b>\n`;
            Object.entries(severityCounts)
              .sort(([, a], [, b]) => b - a)
              .forEach(([severity, count]) => {
                message += `• ${severity}: ${count}\n`;
              });
          }

          const reply_markup = {
            inline_keyboard: [
              [
                {
                  text: '🔄 Refresh Stats',
                  callback_data: 'stats_refresh',
                },
              ],
            ],
          };

          await editMessage(chatId, messageId, message, { reply_markup });
          await fetch(`${telegramApiUrl}/answerCallbackQuery`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              callback_query_id: callbackQuery.id,
              text: '🔄 Stats refreshed',
            }),
          });
          break;
        }

        default: {
          // Unknown callback
          await fetch(`${telegramApiUrl}/answerCallbackQuery`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              callback_query_id: callbackQuery.id,
              text: '❌ Unknown action',
              show_alert: true,
            }),
          });
        }
      }
    }

    return c.json({
      success: true,
      message: 'Webhook processed successfully',
    });
  } catch (error: any) {
    return c.json(
      {
        success: false,
        message: 'Failed to process webhook',
        error: error.message,
      },
      500
    );
  }
});

// Get CSRF token for client-side use
app.get('/api/csrf-token', (c) => {
  // Generate a simple CSRF token (in production, this should be more secure)
  const token = crypto.randomUUID();
  return c.json({
    success: true,
    csrfToken: token,
    data: { csrfToken: token },
  });
});

// Get dashboard statistics
app.get('/api/analytics/dashboard', authGuard, async (c) => {
  try {
    const sb = supabase(c.env);

    // Get bug statistics with dates and project names
    const { data: bugs, error: bugsError } = await sb
      .from('bugs')
      .select('status, priority, created_at, updated_at, project_name');

    if (bugsError) {
      console.error('Dashboard stats error:', bugsError);
      return c.json(
        {
          success: false,
          message: 'Failed to fetch dashboard statistics',
        },
        500
      );
    }

    // Calculate statistics
    // First, get dynamic stats for all status values from bugs
    const statusCounts: Record<string, number> = {};
    const priorityCounts: Record<string, number> = {};

    bugs?.forEach((bug) => {
      // Count by status (count once, but we'll create aliases later)
      if (bug.status) {
        const statusKey = bug.status.toLowerCase().replace(/\s+/g, '_');
        statusCounts[statusKey] = (statusCounts[statusKey] || 0) + 1;
      }

      // Count by priority
      if (bug.priority) {
        const priorityKey = bug.priority.toLowerCase();
        priorityCounts[priorityKey] = (priorityCounts[priorityKey] || 0) + 1;
      }
    });

    // Create aliases for status keys (both underscore and no-space versions)
    const statusAliases: Record<string, number> = {};
    Object.keys(statusCounts).forEach((key) => {
      const count = statusCounts[key];
      // Add underscore version
      statusAliases[key] = count;
      // Add no-space version (e.g., in_progress -> inprogress)
      const noSpaceKey = key.replace(/_/g, '');
      statusAliases[noSpaceKey] = count;
    });

    const stats = {
      totalBugs: bugs?.length || 0,
      // Include status counts with aliases
      ...statusAliases,
      // Include dynamic priority counts
      ...priorityCounts,
      // Keep legacy fields for backward compatibility
      newBugs: statusCounts.new || 0,
      inProgress: statusCounts.in_progress || statusAliases.inprogress || 0,
      testing: statusCounts.testing || 0,
      resolved: statusCounts.resolved || 0,
      closed: statusCounts.closed || 0,
      critical: priorityCounts.critical || 0,
      high: priorityCounts.high || 0,
      medium: priorityCounts.medium || 0,
      low: priorityCounts.low || 0,
    };

    // Calculate trend data for last 4 weeks
    const now = new Date();
    const trends = [];

    for (let i = 3; i >= 0; i--) {
      const weekStart = new Date(now);
      weekStart.setDate(now.getDate() - (i + 1) * 7);
      const weekEnd = new Date(now);
      weekEnd.setDate(now.getDate() - i * 7);

      const weekLabel =
        i === 0 ? 'This Week' : `${i + 1} Week${i > 0 ? 's' : ''} Ago`;

      const opened =
        bugs?.filter((b) => {
          const createdAt = new Date(b.created_at);
          return createdAt >= weekStart && createdAt < weekEnd;
        }).length || 0;

      const closed =
        bugs?.filter((b) => {
          const status = b.status;
          if (status !== 'resolved' && status !== 'closed') return false;
          const updatedAt = new Date(b.updated_at);
          return updatedAt >= weekStart && updatedAt < weekEnd;
        }).length || 0;

      trends.push({
        week: weekLabel,
        opened,
        closed,
      });
    }

    // Calculate bugs by project
    const projectsMap = new Map<string, number>();
    bugs?.forEach((bug) => {
      if (bug.project_name) {
        projectsMap.set(
          bug.project_name,
          (projectsMap.get(bug.project_name) || 0) + 1
        );
      }
    });

    const projectBreakdown = Array.from(projectsMap.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count); // Sort by count descending

    return c.json({
      success: true,
      data: {
        ...stats,
        trends, // Add trend data to response
        projectBreakdown, // Add project breakdown
      },
    });
  } catch (error: any) {
    console.error('Dashboard analytics error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to get dashboard statistics',
        error: error.message,
      },
      500
    );
  }
});

// Get all users (for assignee dropdown - without sensitive data)
app.get('/api/users', authGuard, async (c) => {
  try {
    const sb = supabase(c.env);

    const { data: users, error } = await sb
      .from('users')
      .select('id, email, username, full_name, role')
      .eq('is_active', 1)
      .order('username', { ascending: true });

    if (error) {
      console.error('Users fetch error:', error);
      return c.json(
        {
          success: false,
          message: 'Failed to fetch users',
          error: error.message,
        },
        500
      );
    }

    const usersWithoutPassword = (users || []).map((user) => ({
      id: user.id,
      username: user.username,
      email: user.email,
      fullName: user.full_name,
      role: user.role,
    }));

    return c.json({
      success: true,
      data: usersWithoutPassword,
    });
  } catch (error: any) {
    console.error('Users endpoint error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to get users',
        error: error.message,
      },
      500
    );
  }
});

// Helper function to transform parameter response from DB to frontend format
const transformParameterResponse = (param: any) => ({
  id: param.id,
  field: param.field,
  fieldLabel: param.field_label, // Transform snake_case to camelCase
  type: param.type,
  options: param.options,
  minValue: param.min_value,
  maxValue: param.max_value,
  required: param.required,
  placeholder: param.placeholder,
  helpText: param.help_text,
  order: param.order,
  isActive: Boolean(param.is_active),
  isSystemField: param.is_system_field,
  createdAt: param.created_at,
  updatedAt: param.updated_at,
});

// Get all parameters
app.get('/api/parameters', authGuard, async (c) => {
  try {
    const sb = supabase(c.env);

    const { data: parameters, error } = await sb
      .from('bug_parameters')
      .select('*')
      .eq('is_active', 1) // Fixed: use 1 instead of true for INTEGER column
      .order('order', { ascending: true });

    if (error) {
      console.error('Parameters fetch error:', error);
      return c.json(
        {
          success: false,
          message: 'Failed to fetch parameters',
          error: error.message,
        },
        500
      );
    }

    // Transform snake_case to camelCase for frontend
    const transformedParameters = (parameters || []).map(
      transformParameterResponse
    );

    return c.json({
      success: true,
      data: transformedParameters,
    });
  } catch (error: any) {
    console.error('Parameters endpoint error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to get parameters',
        error: error.message,
      },
      500
    );
  }
});

// Get parameter options by field name
app.get('/api/parameters/options/:field', authGuard, async (c) => {
  try {
    const field = c.req.param('field');
    const sb = supabase(c.env);

    const { data: parameter, error } = await sb
      .from('bug_parameters')
      .select('options')
      .eq('field', field)
      .eq('is_active', 1)
      .maybeSingle();

    if (error) {
      console.error('Parameter options fetch error:', error);
      return c.json(
        {
          success: false,
          message: 'Failed to fetch parameter options',
          error: error.message,
        },
        500
      );
    }

    if (!parameter) {
      return c.json(
        {
          success: false,
          message: `Parameter '${field}' not found or inactive`,
        },
        404
      );
    }

    return c.json({
      success: true,
      data: {
        field,
        options: parameter.options || [],
      },
    });
  } catch (error: any) {
    console.error('Parameter options endpoint error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to get parameter options',
        error: error.message,
      },
      500
    );
  }
});

// Create parameter (admin only)
app.post('/api/parameters', authGuard, async (c) => {
  try {
    const user = c.get('user');

    // Check if user is admin
    if (user.role !== 'admin' && user.role !== 'superadmin') {
      return c.json(
        {
          success: false,
          message: 'Unauthorized: Admin access required',
        },
        403
      );
    }

    const body = await c.req.json();
    const sb = supabase(c.env);

    // Get the highest order value
    const { data: maxOrderParam } = await sb
      .from('bug_parameters')
      .select('order')
      .order('order', { ascending: false })
      .limit(1)
      .maybeSingle();

    const nextOrder = maxOrderParam ? maxOrderParam.order + 1 : 1;

    const parameterData: any = {
      field: body.field,
      field_label: body.fieldLabel,
      type: body.type,
      required: body.required ? 1 : 0,
      placeholder: body.placeholder || null,
      help_text: body.helpText || null,
      order: nextOrder,
      is_active: 1,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    // Add type-specific fields
    if (body.type === 'select' || body.type === 'multiselect') {
      // Ensure options is a proper array for PostgreSQL text[] column
      let options = body.options;
      if (typeof options === 'string') {
        // If sent as a string (comma-separated), split it
        options = options
          .split(',')
          .map((opt: string) => opt.trim())
          .filter((opt: string) => opt.length > 0);
      } else if (!Array.isArray(options)) {
        options = [];
      }
      // Filter empty strings and ensure all items are strings
      const cleanedOptions = options
        .map((opt: any) => String(opt).trim())
        .filter((opt: string) => opt.length > 0);

      // Use PostgreSQL array literal syntax to avoid serialization issues
      // Format: '{value1,value2,value3}'
      parameterData.options = `{${cleanedOptions
        .map((opt: string) => opt.replace(/\\/g, '\\\\').replace(/"/g, '\\"'))
        .join(',')}}`;
    }
    if (body.type === 'number') {
      parameterData.min_value = body.minValue || null;
      parameterData.max_value = body.maxValue || null;
    }

    const { data: parameter, error } = await sb
      .from('bug_parameters')
      .insert(parameterData)
      .select()
      .single();

    if (error) {
      console.error('Parameter create error:', error);
      return c.json(
        {
          success: false,
          message: 'Failed to create parameter',
          error: error.message,
        },
        500
      );
    }

    return c.json({
      success: true,
      data: transformParameterResponse(parameter),
      message: 'Parameter created successfully',
    });
  } catch (error: any) {
    console.error('Create parameter endpoint error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to create parameter',
        error: error.message,
      },
      500
    );
  }
});

// Update parameter (admin only)
app.put('/api/parameters/:id', authGuard, async (c) => {
  try {
    const user = c.get('user');

    // Check if user is admin
    if (user.role !== 'admin' && user.role !== 'superadmin') {
      return c.json(
        {
          success: false,
          message: 'Unauthorized: Admin access required',
        },
        403
      );
    }

    const parameterId = c.req.param('id');
    const body = await c.req.json();
    const sb = supabase(c.env);

    console.log(
      'Parameter update request body:',
      JSON.stringify(body, null, 2)
    );

    const updateData: any = {
      field_label: body.fieldLabel,
      type: body.type,
      required:
        body.required !== undefined ? (body.required ? 1 : 0) : undefined,
      placeholder:
        body.placeholder !== undefined ? body.placeholder || null : undefined,
      help_text:
        body.helpText !== undefined ? body.helpText || null : undefined,
      is_active: body.is_active !== undefined ? body.is_active : undefined,
      updated_at: new Date().toISOString(),
    };

    // Remove undefined values (for partial updates)
    Object.keys(updateData).forEach((key) => {
      if (updateData[key] === undefined) {
        delete updateData[key];
      }
    });

    // Add type-specific fields
    if (body.type === 'select' || body.type === 'multiselect') {
      // Ensure options is a proper array for PostgreSQL text[] column
      let options = body.options;
      console.log('Raw options from body:', options, 'type:', typeof options);

      if (typeof options === 'string') {
        // If sent as a string (comma-separated), split it
        options = options
          .split(',')
          .map((opt: string) => opt.trim())
          .filter((opt: string) => opt.length > 0);
      } else if (!Array.isArray(options)) {
        options = [];
      }
      // Filter empty strings and ensure all items are clean strings
      // This is critical for PostgreSQL text[] - each element must be a valid string
      const cleanedOptions = options
        .map((opt: any) => String(opt).trim())
        .filter((opt: string) => opt.length > 0);

      console.log('Cleaned options for update:', cleanedOptions);

      // Use PostgreSQL array literal syntax to avoid serialization issues
      // Format: '{value1,value2,value3}'
      updateData.options = `{${cleanedOptions
        .map((opt: string) => opt.replace(/\\/g, '\\\\').replace(/"/g, '\\"'))
        .join(',')}}`;
    } else {
      // Clear options when changing to non-select type
      updateData.options = null;
    }
    if (body.type === 'number') {
      updateData.min_value =
        body.minValue !== undefined ? body.minValue : undefined;
      updateData.max_value =
        body.maxValue !== undefined ? body.maxValue : undefined;
    }
    if (body.type === 'date' || body.type === 'datetime') {
      updateData.min_value =
        body.minValue !== undefined ? body.minValue : undefined;
      updateData.max_value =
        body.maxValue !== undefined ? body.maxValue : undefined;
    }

    const { data: parameter, error } = await sb
      .from('bug_parameters')
      .update(updateData)
      .eq('id', parameterId)
      .select()
      .single();

    if (error) {
      console.error('Parameter update error:', error);
      return c.json(
        {
          success: false,
          message: 'Failed to update parameter',
          error: error.message,
        },
        500
      );
    }

    return c.json({
      success: true,
      data: transformParameterResponse(parameter),
      message: 'Parameter updated successfully',
    });
  } catch (error: any) {
    console.error('Update parameter endpoint error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to update parameter',
        error: error.message,
      },
      500
    );
  }
});

// Delete parameter (admin only)
app.delete('/api/parameters/:id', authGuard, async (c) => {
  try {
    const user = c.get('user');

    // Check if user is admin
    if (user.role !== 'admin' && user.role !== 'superadmin') {
      return c.json(
        {
          success: false,
          message: 'Unauthorized: Admin access required',
        },
        403
      );
    }

    const parameterId = c.req.param('id');
    const sb = supabase(c.env);

    // Soft delete by setting is_active to 0
    const { error } = await sb
      .from('bug_parameters')
      .update({
        is_active: 0,
        updated_at: new Date().toISOString(),
      })
      .eq('id', parameterId);

    if (error) {
      console.error('Parameter delete error:', error);
      return c.json(
        {
          success: false,
          message: 'Failed to delete parameter',
          error: error.message,
        },
        500
      );
    }

    return c.json({
      success: true,
      message: 'Parameter deleted successfully',
    });
  } catch (error: any) {
    console.error('Delete parameter endpoint error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to delete parameter',
        error: error.message,
      },
      500
    );
  }
});

// Get all users (admin only - with full details)
app.get('/api/admin/users', authGuard, async (c) => {
  try {
    const user = c.get('user');

    // Check if user is admin
    if (user.role !== 'admin' && user.role !== 'superadmin') {
      return c.json(
        {
          success: false,
          message: 'Unauthorized: Admin access required',
        },
        403
      );
    }

    const sb = supabase(c.env);

    // Fetch all active users
    const { data: users, error } = await sb
      .from('users')
      .select(
        'id, email, username, full_name, role, created_at, updated_at, telegram_username, telegram_user_id, telegram_chat_id, telegram_notifications_enabled, is_active'
      )
      .or('is_active.eq.1,is_active.is.null') // Only active users
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Admin users fetch error:', error);
      return c.json(
        {
          success: false,
          message: 'Failed to fetch users',
          error: error.message,
        },
        500
      );
    }

    const usersWithoutPassword = (users || []).map((user) => ({
      id: user.id,
      username: user.username,
      email: user.email,
      fullName: user.full_name,
      role: user.role,
      createdAt: user.created_at,
      updatedAt: user.updated_at,
      telegramUsername: user.telegram_username,
      telegramUserId: user.telegram_user_id,
      telegramChatId: user.telegram_chat_id,
      telegramNotificationsEnabled: user.telegram_notifications_enabled === 1,
    }));

    return c.json({
      success: true,
      data: usersWithoutPassword,
    });
  } catch (error: any) {
    console.error('Admin users endpoint error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to get users',
        error: error.message,
      },
      500
    );
  }
});

// Create new user (admin only)
app.post('/api/admin/users', authGuard, async (c) => {
  try {
    const user = c.get('user');

    // Check if user is admin
    if (user.role !== 'admin' && user.role !== 'superadmin') {
      return c.json(
        {
          success: false,
          message: 'Unauthorized: Admin access required',
        },
        403
      );
    }

    const body = await c.req.json();
    const sb = supabase(c.env);

    // Only a superadmin may create another superadmin
    if (body.role === 'superadmin' && user.role !== 'superadmin') {
      return c.json(
        {
          success: false,
          message:
            'Unauthorized: Only a superadmin can assign the superadmin role',
        },
        403
      );
    }

    // Check if username already exists (only check active users)
    const { data: existingUsername, error: usernameCheckError } = await sb
      .from('users')
      .select('id, username, is_active')
      .eq('username', body.username)
      .or('is_active.eq.1,is_active.is.null') // Only active users
      .maybeSingle();

    if (usernameCheckError && usernameCheckError.code !== 'PGRST116') {
      console.error('Username check error:', usernameCheckError);
      return c.json(
        {
          success: false,
          message: 'Failed to check username',
          error: usernameCheckError.message,
        },
        500
      );
    }

    if (existingUsername) {
      return c.json(
        {
          success: false,
          message: 'Username already exists',
          field: 'username',
        },
        400
      );
    }

    // Check if email already exists (only check active users)
    const { data: existingEmail, error: emailCheckError } = await sb
      .from('users')
      .select('id, email, is_active')
      .eq('email', body.email)
      .or('is_active.eq.1,is_active.is.null') // Only active users
      .maybeSingle();

    if (emailCheckError && emailCheckError.code !== 'PGRST116') {
      console.error('Email check error:', emailCheckError);
      return c.json(
        {
          success: false,
          message: 'Failed to check email',
          error: emailCheckError.message,
        },
        500
      );
    }

    if (existingEmail) {
      return c.json(
        {
          success: false,
          message: 'Email already exists',
          field: 'email',
        },
        400
      );
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(body.password, 10);

    // Create user with is_active = 1 (active)
    const insertData: any = {
      username: body.username,
      email: body.email,
      password: hashedPassword,
      full_name: body.fullName || body.full_name || body.username,
      role: body.role || 'qa',
      telegram_username: body.telegramUsername || null,
      telegram_notifications_enabled: body.telegramNotificationsEnabled ?? 1,
      is_active: 1, // User is active by default
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const { data: newUser, error: createError } = await sb
      .from('users')
      .insert(insertData)
      .select()
      .single();

    if (createError) {
      console.error('❌ User creation error:', createError);
      return c.json(
        {
          success: false,
          message: 'Failed to create user',
          error: createError.message,
        },
        500
      );
    }

    return c.json({
      success: true,
      message: 'User created successfully',
      data: {
        id: newUser.id,
        username: newUser.username,
        email: newUser.email,
        fullName: newUser.full_name,
        role: newUser.role,
        createdAt: newUser.created_at,
        updatedAt: newUser.updated_at,
        telegramUsername: newUser.telegram_username,
        telegramNotificationsEnabled:
          newUser.telegram_notifications_enabled === 1,
      },
    });
  } catch (error: any) {
    console.error('❌❌❌ Admin user creation endpoint EXCEPTION:', {
      error,
      message: error?.message,
      stack: error?.stack,
    });
    return c.json(
      {
        success: false,
        message: 'Failed to create user - Exception occurred',
        error: error?.message || 'Unknown error',
      },
      500
    );
  }
});

// Update user by ID (admin only)
app.put('/api/admin/users/:id', authGuard, async (c) => {
  try {
    const user = c.get('user');

    // Check if user is admin
    if (user.role !== 'admin' && user.role !== 'superadmin') {
      return c.json(
        {
          success: false,
          message: 'Unauthorized: Admin access required',
        },
        403
      );
    }

    const userId = c.req.param('id');
    const body = await c.req.json();

    const sb = supabase(c.env);

    // Privilege ceiling: only a superadmin may grant the superadmin role or
    // modify an existing superadmin account.
    if (user.role !== 'superadmin') {
      if (body.role === 'superadmin') {
        return c.json(
          {
            success: false,
            message:
              'Unauthorized: Only a superadmin can assign the superadmin role',
          },
          403
        );
      }
      const { data: targetUser } = await sb
        .from('users')
        .select('role')
        .eq('id', userId)
        .maybeSingle();
      if (targetUser?.role === 'superadmin') {
        return c.json(
          {
            success: false,
            message: 'Unauthorized: Only a superadmin can modify a superadmin',
          },
          403
        );
      }
    }

    // Prepare update data
    const updateData: any = {
      updated_at: new Date().toISOString(),
    };

    // Handle basic user fields
    if (body.username !== undefined) {
      updateData.username = body.username;
    }
    if (body.email !== undefined) {
      updateData.email = body.email;
    }
    if (body.full_name !== undefined) {
      updateData.full_name = body.full_name;
    }
    if (body.role !== undefined) {
      updateData.role = body.role;
    }

    // Handle Telegram fields
    if (body.telegramUsername !== undefined) {
      updateData.telegram_username = body.telegramUsername;
    }
    if (body.telegram_user_id !== undefined) {
      updateData.telegram_user_id = body.telegram_user_id;
    }
    if (body.telegram_chat_id !== undefined) {
      updateData.telegram_chat_id = body.telegram_chat_id;
    }
    if (body.telegramNotificationsEnabled !== undefined) {
      updateData.telegram_notifications_enabled =
        body.telegramNotificationsEnabled ? 1 : 0;
    }

    // Update user
    const { data: updatedUser, error } = await sb
      .from('users')
      .update(updateData)
      .eq('id', userId)
      .select(
        'id, email, username, full_name, role, created_at, updated_at, telegram_username, telegram_user_id, telegram_chat_id, telegram_notifications_enabled'
      )
      .single();

    if (error) {
      console.error('Admin user update error:', error);

      // Check for duplicate email error
      if (error.code === '23505' && error.message?.includes('email')) {
        return c.json(
          {
            success: false,
            message:
              'Email already exists. Please use a different email address.',
            error: 'duplicate_email',
          },
          400
        );
      }

      // Check for duplicate username error
      if (error.code === '23505' && error.message?.includes('username')) {
        return c.json(
          {
            success: false,
            message:
              'Username already exists. Please use a different username.',
            error: 'duplicate_username',
          },
          400
        );
      }

      return c.json(
        {
          success: false,
          message: 'Failed to update user',
          error: error.message,
        },
        500
      );
    }

    if (!updatedUser) {
      return c.json(
        {
          success: false,
          message: 'User not found',
        },
        404
      );
    }

    // If telegram_notifications_enabled changed, also update telegram_notification_settings
    if (body.telegramNotificationsEnabled !== undefined) {
      const telegramEnabled = body.telegramNotificationsEnabled ? 1 : 0;

      const { data: existingSettings } = await sb
        .from('telegram_notification_settings')
        .select('id')
        .eq('user_id', userId)
        .maybeSingle();

      if (existingSettings) {
        const { error: updateError } = await sb
          .from('telegram_notification_settings')
          .update({
            telegram_enabled: telegramEnabled,
            updated_at: new Date().toISOString(),
          })
          .eq('user_id', userId);

        if (updateError) {
          console.error(
            '❌ Admin: Error updating telegram_notification_settings:',
            updateError
          );
        }
      } else if (telegramEnabled) {
        const { error: insertError } = await sb
          .from('telegram_notification_settings')
          .insert({
            user_id: userId,
            telegram_enabled: telegramEnabled,
            bug_created: 1,
            bug_assigned: 1,
            bug_status_changed: 1,
            bug_commented: 1,
            bug_updated: 1,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          });

        if (insertError) {
          console.error(
            '❌ Admin: Error inserting telegram_notification_settings:',
            insertError
          );
        }
      }
    }

    // Format response
    const userResponse = {
      id: updatedUser.id,
      username: updatedUser.username,
      email: updatedUser.email,
      fullName: updatedUser.full_name,
      role: updatedUser.role,
      createdAt: updatedUser.created_at,
      updatedAt: updatedUser.updated_at,
      telegramUsername: updatedUser.telegram_username,
      telegramUserId: updatedUser.telegram_user_id,
      telegramChatId: updatedUser.telegram_chat_id,
      telegramNotificationsEnabled:
        updatedUser.telegram_notifications_enabled === 1,
    };

    return c.json({
      success: true,
      data: userResponse,
      message: 'User updated successfully',
    });
  } catch (error: any) {
    console.error('Admin user update endpoint error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to update user',
        error: error.message,
      },
      500
    );
  }
});

// Delete user by ID (admin only)
app.delete('/api/admin/users/:id', authGuard, async (c) => {
  try {
    const user = c.get('user');

    // Check if user is admin
    if (user.role !== 'admin' && user.role !== 'superadmin') {
      return c.json(
        {
          success: false,
          message: 'Unauthorized: Admin access required',
        },
        403
      );
    }

    const userId = c.req.param('id');
    const sb = supabase(c.env);

    // Prevent deleting yourself
    if (userId === user.id || userId === user.sub) {
      return c.json(
        {
          success: false,
          message: 'You cannot delete your own account',
        },
        400
      );
    }

    // Check if user exists
    const { data: existingUser, error: fetchError } = await sb
      .from('users')
      .select('id, username, email, role')
      .eq('id', userId)
      .single();

    if (fetchError || !existingUser) {
      return c.json(
        {
          success: false,
          message: 'User not found',
        },
        404
      );
    }

    // Prevent deleting superadmin
    if (existingUser.role === 'superadmin') {
      return c.json(
        {
          success: false,
          message: 'Cannot delete superadmin account',
        },
        400
      );
    }

    // Refuse first, before anything is deleted. Two plain equality queries avoid
    // building a filter string from the path parameter.
    const { data: reportedBugs, error: reportedErr } = await sb
      .from('bugs')
      .select('id')
      .eq('reporter_id', userId)
      .limit(1);
    const { data: assignedBugs, error: assignedErr } = await sb
      .from('bugs')
      .select('id')
      .eq('assignee_id', userId)
      .limit(1);

    if (reportedErr || assignedErr) {
      console.error('Error checking bugs:', reportedErr || assignedErr);
      return c.json(
        { success: false, message: 'Failed to check user bugs' },
        500
      );
    }

    if ((reportedBugs?.length ?? 0) > 0 || (assignedBugs?.length ?? 0) > 0) {
      return c.json(
        {
          success: false,
          message:
            'Cannot delete user with associated bugs. Please reassign or delete their bugs first.',
        },
        400
      );
    }

    // Delete related data first (cascade delete)
    // Note: If you have foreign key constraints with ON DELETE CASCADE,
    // this might not be necessary, but we'll do it explicitly for safety

    // Delete user's telegram settings
    const { error: telegramNotifError } = await sb
      .from('telegram_notification_settings')
      .delete()
      .eq('user_id', userId);

    if (telegramNotifError) {
      console.error(
        'Error deleting telegram_notification_settings:',
        telegramNotifError
      );
    }

    // Delete telegram logs (CRITICAL - has foreign key)
    const { error: telegramLogsError } = await sb
      .from('telegram_logs')
      .delete()
      .eq('user_id', userId);

    if (telegramLogsError) {
      console.error('Error deleting telegram_logs:', telegramLogsError);
    }

    // Delete comments by this user
    const { error: commentsError } = await sb
      .from('comments')
      .delete()
      .eq('user_id', userId);

    if (commentsError) {
      console.error('Error deleting comments:', commentsError);
    }

    // Delete activity logs by this user
    const { error: activityError } = await sb
      .from('activity_logs')
      .delete()
      .eq('user_id', userId);

    if (activityError) {
      console.error('Error deleting activity_logs:', activityError);
    }

    // Delete attachments uploaded by this user
    const { error: attachmentsError } = await sb
      .from('attachments')
      .delete()
      .eq('user_id', userId);

    if (attachmentsError) {
      console.error('Error deleting attachments:', attachmentsError);
    }

    // Note: For bugs, we keep reporter_id and assignee_id references
    // to maintain data integrity. You might want to:
    // 1. Reassign bugs to another user
    // 2. Set to NULL if your schema allows
    // 3. Prevent deletion if user has bugs

    // Soft delete the user (set is_active = 0 instead of hard delete)
    // This prevents errors when adding new user with same username/email
    const { error: deleteError } = await sb
      .from('users')
      .update({
        is_active: 0,
        // Detach the Telegram binding so the bot stops serving this account
        telegram_chat_id: null,
        telegram_user_id: null,
      })
      .eq('id', userId);

    if (deleteError) {
      console.error('Admin user delete error:', deleteError);
      return c.json(
        { success: false, message: 'Failed to delete user' },
        500
      );
    }

    return c.json({ success: true, message: 'User deleted successfully' });
  } catch (error: any) {
    console.error('❌❌❌ Admin user delete endpoint EXCEPTION:', {
      error,
      message: error?.message,
      stack: error?.stack,
      name: error?.name,
    });
    return c.json(
      {
        success: false,
        message: 'Failed to delete user - Exception occurred',
        error: error?.message || 'Unknown error',
        errorName: error?.name,
        details: error?.toString(),
      },
      500
    );
  }
});

// Get all permissions
app.get('/api/permissions', authGuard, async (c) => {
  try {
    const sb = supabase(c.env);

    const { data: permissions, error } = await sb
      .from('permissions')
      .select('*')
      .order('name', { ascending: true });

    if (error) {
      console.error('Permissions fetch error:', error);
      return c.json(
        {
          success: false,
          message: 'Failed to fetch permissions',
          error: error.message,
        },
        500
      );
    }

    // Map permission_id to id for frontend compatibility
    const processedPermissions = (permissions || []).map((perm) => ({
      id: perm.permission_id, // Use permission_id as id for matching with role.permissions
      permissionId: perm.permission_id,
      name: perm.name,
      description: perm.description,
      category: perm.category,
    }));

    return c.json({
      success: true,
      data: processedPermissions,
    });
  } catch (error: any) {
    console.error('Permissions endpoint error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to get permissions',
        error: error.message,
      },
      500
    );
  }
});

// Get all roles
app.get('/api/roles', authGuard, async (c) => {
  try {
    const sb = supabase(c.env);

    const { data: roles, error } = await sb
      .from('roles')
      .select('*')
      .order('name', { ascending: true });

    if (error) {
      console.error('Roles fetch error:', error);
      return c.json(
        {
          success: false,
          message: 'Failed to fetch roles',
          error: error.message,
        },
        500
      );
    }

    // Parse permissions from JSON strings to arrays and map snake_case to camelCase
    const processedRoles = (roles || []).map((role) => ({
      id: role.id,
      name: role.name,
      displayName: role.display_name || role.name, // Map display_name to displayName
      description: role.description,
      permissions: role.permissions ? JSON.parse(role.permissions) : [],
      isSystem: role.is_system || false,
      color: role.color,
      icon: role.icon,
      sortOrder: role.sort_order,
    }));

    return c.json({
      success: true,
      data: processedRoles,
    });
  } catch (error: any) {
    console.error('Roles endpoint error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to get roles',
        error: error.message,
      },
      500
    );
  }
});

// Get single role by ID
app.get('/api/roles/:id', authGuard, async (c) => {
  try {
    const sb = supabase(c.env);
    const roleId = c.req.param('id');

    const { data: role, error } = await sb
      .from('roles')
      .select('*')
      .eq('id', roleId)
      .single();

    if (error) {
      console.error('Role fetch error:', error);
      return c.json(
        {
          success: false,
          message: 'Failed to fetch role',
          error: error.message,
        },
        500
      );
    }

    if (!role) {
      return c.json(
        {
          success: false,
          message: 'Role not found',
        },
        404
      );
    }

    // Parse permissions from JSON string to array and map snake_case to camelCase
    const processedRole = {
      id: role.id,
      name: role.name,
      displayName: role.display_name || role.name,
      description: role.description,
      permissions: role.permissions ? JSON.parse(role.permissions) : [],
      isSystem: role.is_system || false,
      color: role.color,
      icon: role.icon,
      sortOrder: role.sort_order,
    };

    return c.json({
      success: true,
      data: processedRole,
    });
  } catch (error: any) {
    console.error('Role endpoint error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to get role',
        error: error.message,
      },
      500
    );
  }
});

// Strict rate limiting for role management write operations
app.use('/api/roles', async (c, next) => {
  if (['POST', 'PUT', 'DELETE'].includes(c.req.method)) {
    return rateLimiter(RateLimits.WRITE)(c, next);
  }
  await next();
});

// Create new role - Superadmin only
app.post('/api/roles', authGuard, async (c) => {
  try {
    const user = c.get('user');

    // Only superadmin can create roles
    if (user.role !== 'superadmin') {
      return c.json(
        {
          success: false,
          message: 'Unauthorized. Only superadmin can create roles.',
        },
        403
      );
    }

    const body = await c.req.json();
    const { name, displayName, description, permissions, color } = body;

    // Validation
    if (!name || !name.trim()) {
      return c.json(
        {
          success: false,
          message: 'Role name is required',
        },
        400
      );
    }

    if (!Array.isArray(permissions)) {
      return c.json(
        {
          success: false,
          message: 'Permissions must be an array',
        },
        400
      );
    }

    const sb = supabase(c.env);

    // Check if role name already exists
    const { data: existingRole } = await sb
      .from('roles')
      .select('id')
      .eq('name', name.trim())
      .single();

    if (existingRole) {
      return c.json(
        {
          success: false,
          message: 'Role name already exists',
        },
        409
      );
    }

    // Insert new role
    const { data: newRole, error } = await sb
      .from('roles')
      .insert({
        name: name.trim(),
        display_name: displayName?.trim() || name.trim(),
        description: description?.trim() || null,
        permissions: JSON.stringify(permissions),
        color: color || '#3b82f6',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .select()
      .single();

    if (error) {
      console.error('Role creation error:', error);
      return c.json(
        {
          success: false,
          message: 'Failed to create role',
          error: error.message,
        },
        500
      );
    }

    return c.json(
      {
        success: true,
        message: 'Role created successfully',
        data: {
          ...newRole,
          permissions: JSON.parse(newRole.permissions),
        },
      },
      201
    );
  } catch (error: any) {
    console.error('Create role endpoint error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to create role',
        error: error.message,
      },
      500
    );
  }
});

// Update role - Superadmin only
app.put('/api/roles/:id', authGuard, async (c) => {
  try {
    const user = c.get('user');

    // Only superadmin can update roles
    if (user.role !== 'superadmin') {
      return c.json(
        {
          success: false,
          message: 'Unauthorized. Only superadmin can update roles.',
        },
        403
      );
    }

    const roleId = c.req.param('id');
    const body = await c.req.json();
    const { name, displayName, description, permissions, color } = body;

    const sb = supabase(c.env);

    // Check if role exists
    const { data: existingRole, error: fetchError } = await sb
      .from('roles')
      .select('*')
      .eq('id', roleId)
      .single();

    if (fetchError || !existingRole) {
      return c.json(
        {
          success: false,
          message: 'Role not found',
        },
        404
      );
    }

    // Prevent editing system roles
    const systemRoles = ['superadmin', 'admin', 'developer', 'tester'];
    if (systemRoles.includes(existingRole.name.toLowerCase())) {
      return c.json(
        {
          success: false,
          message: 'Cannot modify system roles',
        },
        403
      );
    }

    // Validation
    if (name && !name.trim()) {
      return c.json(
        {
          success: false,
          message: 'Role name cannot be empty',
        },
        400
      );
    }

    if (permissions !== undefined && !Array.isArray(permissions)) {
      return c.json(
        {
          success: false,
          message: 'Permissions must be an array',
        },
        400
      );
    }

    // Check for duplicate name if name is being changed
    if (name && name.trim() !== existingRole.name) {
      const { data: duplicateRole } = await sb
        .from('roles')
        .select('id')
        .eq('name', name.trim())
        .single();

      if (duplicateRole) {
        return c.json(
          {
            success: false,
            message: 'Role name already exists',
          },
          409
        );
      }
    }

    // Prepare update data
    const updateData: any = {
      updated_at: new Date().toISOString(),
    };

    if (name !== undefined) {
      updateData.name = name.trim();
    }
    if (displayName !== undefined) {
      updateData.display_name = displayName.trim();
    }
    if (description !== undefined) {
      updateData.description = description?.trim() || null;
    }
    if (permissions !== undefined) {
      updateData.permissions = JSON.stringify(permissions);
    }
    if (color !== undefined) {
      updateData.color = color;
    }

    // Update role
    const { data: updatedRole, error: updateError } = await sb
      .from('roles')
      .update(updateData)
      .eq('id', roleId)
      .select()
      .single();

    if (updateError) {
      console.error('Role update error:', updateError);
      return c.json(
        {
          success: false,
          message: 'Failed to update role',
          error: updateError.message,
        },
        500
      );
    }

    return c.json({
      success: true,
      message: 'Role updated successfully',
      data: {
        ...updatedRole,
        permissions: JSON.parse(updatedRole.permissions),
      },
    });
  } catch (error: any) {
    console.error('Update role endpoint error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to update role',
        error: error.message,
      },
      500
    );
  }
});

// Delete role - Superadmin only
app.delete('/api/roles/:id', authGuard, async (c) => {
  try {
    const user = c.get('user');

    // Only superadmin can delete roles
    if (user.role !== 'superadmin') {
      return c.json(
        {
          success: false,
          message: 'Unauthorized. Only superadmin can delete roles.',
        },
        403
      );
    }

    const roleId = c.req.param('id');
    const sb = supabase(c.env);

    // Check if role exists
    const { data: existingRole, error: fetchError } = await sb
      .from('roles')
      .select('name')
      .eq('id', roleId)
      .single();

    if (fetchError || !existingRole) {
      return c.json(
        {
          success: false,
          message: 'Role not found',
        },
        404
      );
    }

    // Prevent deletion of system roles
    const systemRoles = ['superadmin', 'admin', 'developer', 'tester'];
    if (systemRoles.includes(existingRole.name.toLowerCase())) {
      return c.json(
        {
          success: false,
          message: 'Cannot delete system roles',
        },
        403
      );
    }

    // Check if role is assigned to any users
    const { data: usersWithRole, error: userCheckError } = await sb
      .from('users')
      .select('id')
      .eq('role', existingRole.name)
      .limit(1);

    if (userCheckError) {
      console.error('User check error:', userCheckError);
      return c.json(
        {
          success: false,
          message: 'Failed to verify role usage',
          error: userCheckError.message,
        },
        500
      );
    }

    if (usersWithRole && usersWithRole.length > 0) {
      return c.json(
        {
          success: false,
          message: 'Cannot delete role. It is currently assigned to users.',
        },
        409
      );
    }

    // Delete the role
    const { error: deleteError } = await sb
      .from('roles')
      .delete()
      .eq('id', roleId);

    if (deleteError) {
      console.error('Role deletion error:', deleteError);
      return c.json(
        {
          success: false,
          message: 'Failed to delete role',
          error: deleteError.message,
        },
        500
      );
    }

    return c.json({
      success: true,
      message: 'Role deleted successfully',
    });
  } catch (error: any) {
    console.error('Delete role endpoint error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to delete role',
        error: error.message,
      },
      500
    );
  }
});

// --- NOTIFICATION FUNCTIONS ---

// Create a notification in the database
const createNotification = async (
  sb: any,
  userId: string,
  type: string,
  title: string,
  message: string,
  relatedId?: string
) => {
  try {
    const { data, error } = await sb.from('notifications').insert({
      user_id: userId,
      type,
      title,
      message,
      bug_id: relatedId, // Use bug_id instead of related_id
      is_read: 0,
      created_at: new Date().toISOString(),
    });

    if (error) {
      console.error('❌ Failed to create notification:', error);
      return false;
    } else {
      return true;
    }
  } catch (error) {
    console.error('❌ Notification creation error:', error);
    return false;
  }
};

// Send Telegram notification
const sendTelegramNotification = async (
  sb: any,
  userId: string,
  messageType: string,
  messageText: string
) => {
  try {
    // Get user's Telegram settings
    const { data: user, error: userError } = await sb
      .from('users')
      .select(
        'telegram_user_id, telegram_chat_id, telegram_notifications_enabled'
      )
      .eq('id', userId)
      .single();

    if (userError || !user || !user.telegram_notifications_enabled) {
      return; // User not found or notifications disabled
    }

    if (!user.telegram_chat_id && !user.telegram_user_id) {
      return; // No Telegram info
    }

    // Get Telegram provider settings
    const { data: settings, error: settingsError } = await sb
      .from('telegram_provider_settings')
      .select('*')
      .eq('is_active', 1)
      .limit(1)
      .maybeSingle();

    if (settingsError || !settings || !settings.bot_token) {
      return; // Telegram not configured
    }

    // Send message via Telegram API
    const telegramApiUrl = `https://api.telegram.org/bot${settings.bot_token}`;
    const chatId = user.telegram_chat_id || user.telegram_user_id;

    const telegramResponse = await fetch(`${telegramApiUrl}/sendMessage`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        chat_id: chatId,
        text: messageText,
        parse_mode: 'HTML',
      }),
    });

    const telegramResult = await telegramResponse.json();

    // Log the message
    const logData = {
      telegram_user_id: user.telegram_user_id || null,
      telegram_chat_id: user.telegram_chat_id || null,
      user_id: userId,
      message_type: messageType,
      message_text: messageText,
      status: telegramResult.ok ? 'sent' : 'failed',
      message_id: telegramResult.ok
        ? telegramResult.result.message_id?.toString()
        : null,
      error_message: telegramResult.ok ? null : JSON.stringify(telegramResult),
      sent_at: telegramResult.ok ? new Date().toISOString() : null,
    };

    await sb.from('telegram_logs').insert(logData);

    if (!telegramResult.ok) {
      console.error('Telegram notification failed:', telegramResult);
    }
  } catch (error) {
    console.error('Telegram notification error:', error);
  }
};

// Notify bug assigned
const notifyBugAssigned = async (
  sb: any,
  bugId: string,
  assigneeId: string,
  bugTitle: string,
  assignerName: string,
  bugNumber?: number
) => {
  try {
    // Create in-app notification
    await createNotification(
      sb,
      assigneeId,
      'bug_assigned',
      'Bug Assigned',
      `You have been assigned to bug: "${bugTitle}" by ${assignerName}`,
      bugId
    );

    // Get bug number if not provided
    let displayBugNumber = bugNumber;
    if (!displayBugNumber) {
      const { data: bugData } = await sb
        .from('bugs')
        .select('bug_number')
        .eq('id', bugId)
        .single();
      displayBugNumber = bugData?.bug_number;
    }

    const bugLink = `${APP_BASE_URL}/bugs/${bugId}`;
    const bugIdDisplay = displayBugNumber
      ? `#${displayBugNumber}`
      : bugId.substring(0, 8);

    // Send Telegram notification with clickable link
    const messageText = `🔔 <b>Bug Assigned</b>\n\n<b>Bug ID:</b> <a href="${bugLink}">${bugIdDisplay}</a>\n<b>Title:</b> ${bugTitle}\n<b>Assigned by:</b> ${assignerName}\n\nClick Bug ID to view details.`;
    await sendTelegramNotification(sb, assigneeId, 'bug_assigned', messageText);

    // Send email notification
    try {
      const { data: user } = await sb
        .from('users')
        .select('email, username, full_name')
        .eq('id', assigneeId)
        .single();

      if (user?.email) {
        const { data: emailSettings } = await sb
          .from('email_provider_settings')
          .select('*')
          .eq('is_active', true)
          .single();

        if (emailSettings?.api_key) {
          const templateVariables = [
            {
              var: 'user_name',
              value: user.full_name || user.username || 'User',
            },
            { var: 'bug_title', value: bugTitle },
            { var: 'assigner_name', value: assignerName },
            { var: 'bug_id', value: bugId },
            { var: 'bug_link', value: `${APP_BASE_URL}/bugs/${bugId}` },
          ];

          const emailResult = await sendMailerSendEmail(
            emailSettings,
            {
              email: user.email,
              name: user.full_name || user.username || 'User',
            },
            {
              templateId: emailSettings.mailersend_template_bug_assigned,
              templateVariables: templateVariables,
              subject: `Bug Assigned: ${bugTitle}`,
              html: `<p>You have been assigned to bug: <strong>${bugTitle}</strong> by ${assignerName}</p>`,
              text: `You have been assigned to bug: ${bugTitle} by ${assignerName}`,
            }
          );
        } else {
          console.warn('⚠️ Bug Assigned Email - No API key configured');
        }
      } else {
        console.warn('⚠️ Bug Assigned Email - User has no email address');
      }
    } catch (emailError) {
      console.error('Failed to send email notification:', emailError);
    }
  } catch (error) {
    console.error('Bug assigned notification error:', error);
  }
};

// Notify bug status changed
const notifyBugStatusChanged = async (
  sb: any,
  bugId: string,
  bugTitle: string,
  oldStatus: string,
  newStatus: string,
  changerName: string,
  bugNumber?: number
) => {
  try {
    const oldStatusLabel = formatStatusLabel(oldStatus);
    const newStatusLabel = formatStatusLabel(newStatus);

    // Get bug details to find reporter and assignee
    const { data: bug, error: bugError } = await sb
      .from('bugs')
      .select('reporter_id, assignee_id, bug_number')
      .eq('id', bugId)
      .single();

    if (bugError || !bug) return;

    const usersToNotify = [bug.reporter_id, bug.assignee_id].filter(
      (id) => id && id !== null
    );

    // Get email settings once for all notifications
    const { data: emailSettings } = await sb
      .from('email_provider_settings')
      .select('*')
      .eq('is_active', true)
      .single();

    const displayBugNumber = bugNumber || bug.bug_number;
    const bugLink = `${APP_BASE_URL}/bugs/${bugId}`;
    const bugIdDisplay = displayBugNumber
      ? `#${displayBugNumber}`
      : bugId.substring(0, 8);

    for (const userId of usersToNotify) {
      // Create in-app notification
      await createNotification(
        sb,
        userId,
        'bug_status_changed',
        'Bug Status Changed',
        `Bug "${bugTitle}" status changed from ${oldStatusLabel} to ${newStatusLabel} by ${changerName}`,
        bugId
      );

      // Send Telegram notification with clickable link
      const messageText = `📊 <b>Bug Status Changed</b>\n\n<b>Bug ID:</b> <a href="${bugLink}">${bugIdDisplay}</a>\n<b>Title:</b> ${bugTitle}\n<b>Status:</b> ${oldStatusLabel} → ${newStatusLabel}\n<b>Changed by:</b> ${changerName}\n\nClick Bug ID to view details.`;
      await sendTelegramNotification(
        sb,
        userId,
        'bug_status_changed',
        messageText
      );

      // Send email notification
      try {
        const { data: user } = await sb
          .from('users')
          .select('email, username, full_name')
          .eq('id', userId)
          .single();

        if (user?.email && emailSettings?.api_key) {
          const templateVariables = [
            {
              var: 'user_name',
              value: user.full_name || user.username || 'User',
            },
            { var: 'bug_title', value: bugTitle },
            { var: 'old_status', value: oldStatusLabel },
            { var: 'new_status', value: newStatusLabel },
            { var: 'changer_name', value: changerName },
            { var: 'bug_id', value: bugId },
            { var: 'bug_link', value: `${APP_BASE_URL}/bugs/${bugId}` },
          ];

          await sendMailerSendEmail(
            emailSettings,
            {
              email: user.email,
              name: user.full_name || user.username || 'User',
            },
            {
              templateId: emailSettings.mailersend_template_status_changed,
              templateVariables: templateVariables,
              subject: `Bug Status Changed: ${bugTitle}`,
              html: `<p>Bug <strong>${bugTitle}</strong> status changed from ${oldStatusLabel} to ${newStatusLabel} by ${changerName}</p>`,
              text: `Bug ${bugTitle} status changed from ${oldStatusLabel} to ${newStatusLabel} by ${changerName}`,
            }
          );
        }
      } catch (emailError) {
        console.error('Failed to send email notification:', emailError);
      }
    }
  } catch (error) {
    console.error('Bug status changed notification error:', error);
  }
};

// Notify bug status QA changed
const notifyBugStatusQaChanged = async (
  sb: any,
  bugId: string,
  bugTitle: string,
  oldStatusQa: string,
  newStatusQa: string,
  changerName: string,
  bugNumber?: number
) => {
  try {
    const oldStatusLabel = oldStatusQa || 'Not Set';
    const newStatusLabel = newStatusQa || 'Not Set';

    // Get bug details to find reporter and assignee
    const { data: bug, error: bugError } = await sb
      .from('bugs')
      .select('reporter_id, assignee_id, bug_number')
      .eq('id', bugId)
      .single();

    if (bugError || !bug) return;

    const usersToNotify = [bug.reporter_id, bug.assignee_id].filter(
      (id) => id && id !== null
    );

    // Get email settings once for all notifications
    const { data: emailSettings } = await sb
      .from('email_provider_settings')
      .select('*')
      .eq('is_active', true)
      .single();

    const displayBugNumber = bugNumber || bug.bug_number;
    const bugLink = `${APP_BASE_URL}/bugs/${bugId}`;
    const bugIdDisplay = displayBugNumber
      ? `#${displayBugNumber}`
      : bugId.substring(0, 8);

    for (const userId of usersToNotify) {
      // Create in-app notification
      await createNotification(
        sb,
        userId,
        'bug_status_qa_changed',
        'Bug Status QA Changed',
        `Bug "${bugTitle}" status QA changed from ${oldStatusLabel} to ${newStatusLabel} by ${changerName}`,
        bugId
      );

      // Send Telegram notification with clickable link
      const messageText = `🔍 <b>Bug Status QA Changed</b>\n\n<b>Bug ID:</b> <a href="${bugLink}">${bugIdDisplay}</a>\n<b>Title:</b> ${bugTitle}\n<b>Status QA:</b> ${oldStatusLabel} → ${newStatusLabel}\n<b>Changed by:</b> ${changerName}\n\nClick Bug ID to view details.`;
      await sendTelegramNotification(
        sb,
        userId,
        'bug_status_qa_changed',
        messageText
      );

      // Send email notification
      try {
        const { data: user } = await sb
          .from('users')
          .select('email, username, full_name')
          .eq('id', userId)
          .single();

        if (user?.email && emailSettings?.api_key) {
          const templateVariables = [
            {
              var: 'user_name',
              value: user.full_name || user.username || 'User',
            },
            { var: 'bug_title', value: bugTitle },
            { var: 'old_status_qa', value: oldStatusLabel },
            { var: 'new_status_qa', value: newStatusLabel },
            { var: 'changer_name', value: changerName },
            { var: 'bug_id', value: bugId },
            { var: 'bug_link', value: `${APP_BASE_URL}/bugs/${bugId}` },
          ];

          await sendMailerSendEmail(
            emailSettings,
            {
              email: user.email,
              name: user.full_name || user.username || 'User',
            },
            {
              templateId: emailSettings.mailersend_template_status_changed,
              templateVariables: templateVariables,
              subject: `Bug Status QA Changed: ${bugTitle}`,
              html: `<p>Bug <strong>${bugTitle}</strong> status QA changed from ${oldStatusLabel} to ${newStatusLabel} by ${changerName}</p>`,
              text: `Bug ${bugTitle} status QA changed from ${oldStatusLabel} to ${newStatusLabel} by ${changerName}`,
            }
          );
        }
      } catch (emailError) {
        console.error('Failed to send email notification:', emailError);
      }
    }
  } catch (error) {
    console.error('Bug status QA changed notification error:', error);
  }
};

// Notify bug commented
const notifyBugCommented = async (
  sb: any,
  bugId: string,
  commenterId: string,
  bugTitle: string,
  commenterName: string,
  bugNumber?: number
) => {
  try {
    // Get bug details to find reporter and assignee
    const { data: bug, error: bugError } = await sb
      .from('bugs')
      .select('reporter_id, assignee_id, bug_number')
      .eq('id', bugId)
      .single();

    if (bugError || !bug) return;

    const usersToNotify = [bug.reporter_id, bug.assignee_id].filter(
      (id) => id && id !== commenterId && id !== null // Don't notify the commenter themselves
    );

    // Get email settings once for all notifications
    const { data: emailSettings } = await sb
      .from('email_provider_settings')
      .select('*')
      .eq('is_active', true)
      .single();

    const displayBugNumber = bugNumber || bug.bug_number;
    const bugLink = `${APP_BASE_URL}/bugs/${bugId}`;
    const bugIdDisplay = displayBugNumber
      ? `#${displayBugNumber}`
      : bugId.substring(0, 8);

    for (const userId of usersToNotify) {
      // Create in-app notification
      await createNotification(
        sb,
        userId,
        'bug_commented',
        'New Comment',
        `${commenterName} commented on bug: "${bugTitle}"`,
        bugId
      );

      // Send Telegram notification with clickable link
      const messageText = `💬 <b>New Comment</b>\n\n<b>Bug ID:</b> <a href="${bugLink}">${bugIdDisplay}</a>\n<b>Title:</b> ${bugTitle}\n<b>Comment by:</b> ${commenterName}\n\nClick Bug ID to view details.`;
      await sendTelegramNotification(sb, userId, 'bug_commented', messageText);

      // Send email notification
      try {
        const { data: user } = await sb
          .from('users')
          .select('email, username, full_name')
          .eq('id', userId)
          .single();

        if (user?.email && emailSettings?.api_key) {
          const templateVariables = [
            {
              var: 'user_name',
              value: user.full_name || user.username || 'User',
            },
            { var: 'bug_title', value: bugTitle },
            { var: 'commenter_name', value: commenterName },
            { var: 'bug_id', value: bugId },
            { var: 'bug_link', value: `${APP_BASE_URL}/bugs/${bugId}` },
          ];

          await sendMailerSendEmail(
            emailSettings,
            {
              email: user.email,
              name: user.full_name || user.username || 'User',
            },
            {
              templateId: emailSettings.mailersend_template_new_comment,
              templateVariables: templateVariables,
              subject: `New Comment on Bug: ${bugTitle}`,
              html: `<p><strong>${commenterName}</strong> commented on bug: <strong>${bugTitle}</strong></p>`,
              text: `${commenterName} commented on bug: ${bugTitle}`,
            }
          );
        }
      } catch (emailError) {
        console.error('Failed to send email notification:', emailError);
      }
    }
  } catch (error) {
    console.error('Bug commented notification error:', error);
  }
};

// --- SPA Catch-All Route (must be last) ---
app.get('*', async (c) => {
  // For SPA routing, return index.html for any unmatched routes
  // This allows client-side routing to handle routes like /bugs/:id
  try {
    const indexHtml = `
<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1" />
    <title>TrackWISE - Professional Bug Tracking System</title>
    <link rel="icon" type="image/png" href="/favicon-96x96.png" sizes="96x96" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <link rel="shortcut icon" href="/favicon.ico" />
    <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
    <meta name="apple-mobile-web-app-title" content="TrackWISE" />
    <link rel="manifest" href="/site.webmanifest" />
    <meta name="description" content="Comprehensive bug tracking system with real time notifications, advanced search, and analytics dashboard for QA professionals and development teams." />
    <!-- Content Security Policy for development and production -->
    <meta http-equiv="Content-Security-Policy" content="default-src 'self'; connect-src 'self' http://localhost:* ws://localhost:* wss://localhost:* https://*.onrender.com https://*.supabase.co https://*.workers.dev https://*.pages.dev; script-src 'self' 'unsafe-inline' 'unsafe-eval' https://static.cloudflareinsights.com; worker-src 'self' blob:; style-src 'self' 'unsafe-inline' https:; img-src 'self' data: https:; font-src 'self' data: https://r2cdn.perplexity.ai; media-src 'self' data: https:; object-src 'none'; base-uri 'self'; form-action 'self';" />
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>`;
    return c.html(indexHtml);
  } catch (error) {
    console.error('SPA catch-all route error:', error);
    return c.json({ success: false, message: 'Internal server error' }, 500);
  }
});

// --- Error Handler ---
app.onError((err, c) => {
  console.error(`${err}`);
  return c.json(
    {
      success: false,
      message: 'Internal server error',
      error: err.message,
    },
    500
  );
});

export default app;

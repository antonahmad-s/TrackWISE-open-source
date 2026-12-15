import nodemailer from 'nodemailer';
import DOMPurify from 'isomorphic-dompurify';
import type { Notification } from '../shared/schema';
import {
  logEmailAttempt,
  updateEmailStatus,
  isEmailBouncing,
} from './email-monitoring.ts';

// Load environment variables
import dotenv from 'dotenv';
import path from 'path';
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

import { logger } from './lib/logger';

// Email validation regex (RFC 5322 compliant)
const EMAIL_REGEX =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;

// 🔒 SECURITY: Rate limiting storage with TTL cleanup
// TODO: Replace with Redis for production multi-instance deployments
interface RateLimitEntry {
  count: number;
  resetTime: number;
  lastAttempt: number;
  blocked: boolean;
}

const emailRateLimit = new Map<string, RateLimitEntry>();
const RATE_LIMIT_WINDOW = 60 * 1000; // 1 minute
const RATE_LIMIT_MAX = 10; // 10 emails per minute per recipient
const RATE_LIMIT_BLOCK_DURATION = 5 * 60 * 1000; // 5 minutes block for excessive attempts

// 🔒 SECURITY: Sanitize HTML content for email with XSS protection
function sanitizeEmailContent(content: string): string {
  if (!content || typeof content !== 'string') {
    return '';
  }

  // First pass: Escape HTML entities to prevent XSS
  let escaped = content
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;')
    .replace(/\//g, '&#x2F;');

  // Configure DOMPurify for email-safe HTML (second pass for allowed tags)
  const config = {
    ALLOWED_TAGS: [
      'p',
      'br',
      'strong',
      'em',
      'u',
      'h1',
      'h2',
      'h3',
      'h4',
      'h5',
      'h6',
      'ul',
      'ol',
      'li',
      'a',
    ],
    ALLOWED_ATTR: ['href', 'target', 'rel'],
    ALLOW_DATA_ATTR: false,
    FORBID_TAGS: [
      'script',
      'style',
      'iframe',
      'object',
      'embed',
      'form',
      'input',
      'button',
      'base',
      'link',
      'meta',
    ],
    FORBID_ATTR: [
      'onclick',
      'onload',
      'onerror',
      'onmouseover',
      'onmouseout',
      'onkeydown',
      'onkeyup',
      'onkeypress',
      'oninput',
      'onchange',
      'onfocus',
      'onblur',
      'onsubmit',
    ],
  };

  return DOMPurify.sanitize(escaped, config);
}

// 🔒 SECURITY: Escape text for safe HTML insertion
function escapeHtml(text: string): string {
  if (!text || typeof text !== 'string') {
    return '';
  }

  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;')
    .replace(/\//g, '&#x2F;');
}

// 🔒 SECURITY: Enhanced email validation with header injection prevention
function isValidEmail(email: string): { valid: boolean; reason?: string } {
  if (!email || typeof email !== 'string') {
    return { valid: false, reason: 'Email must be a non-empty string' };
  }

  // Trim whitespace
  email = email.trim();

  // Basic length checks
  if (email.length > 254) {
    return { valid: false, reason: 'Email exceeds maximum length (254 chars)' };
  }
  if (email.length < 3) {
    return { valid: false, reason: 'Email too short (minimum 3 chars)' };
  }

  // 🔒 SECURITY: Check for email header injection attempts
  const injectionPatterns = [
    /[\r\n]/, // Newline characters
    /\0/, // Null byte
    /%0[ad]/i, // URL-encoded newlines
    /content-type:/i, // Header injection attempt
    /bcc:/i, // Blind carbon copy injection
    /cc:/i, // Carbon copy injection
    /to:/i, // To header injection
  ];

  for (const pattern of injectionPatterns) {
    if (pattern.test(email)) {
      logger.error(`🚨 Email header injection attempt detected: ${email}`);
      return { valid: false, reason: 'Email contains invalid characters' };
    }
  }

  // Check for basic format
  if (!EMAIL_REGEX.test(email)) {
    return { valid: false, reason: 'Invalid email format' };
  }

  // Additional checks for common issues
  const [localPart, domainPart] = email.split('@');
  if (!localPart || !domainPart) {
    return { valid: false, reason: 'Email must contain @ symbol' };
  }

  // Local part should not be longer than 64 characters
  if (localPart.length > 64) {
    return { valid: false, reason: 'Local part exceeds 64 characters' };
  }

  // 🔒 SECURITY: Check for suspicious patterns in local part
  if (
    /^\./.test(localPart) ||
    /\.$/.test(localPart) ||
    /\.\./.test(localPart)
  ) {
    return { valid: false, reason: 'Invalid local part format' };
  }

  // Domain should have at least one dot and valid TLD
  if (!domainPart.includes('.') || domainPart.length < 4) {
    return { valid: false, reason: 'Invalid domain format' };
  }

  // 🔒 SECURITY: Check for suspicious domain patterns
  const domainParts = domainPart.split('.');
  const tld = domainParts[domainParts.length - 1];
  if (tld.length < 2 || tld.length > 63) {
    return { valid: false, reason: 'Invalid TLD length' };
  }

  // Check for localhost/internal addresses (should not send emails externally)
  const internalDomains = ['localhost', '127.0.0.1', '0.0.0.0', 'internal'];
  if (
    internalDomains.some((domain) => domainPart.toLowerCase().includes(domain))
  ) {
    return { valid: false, reason: 'Cannot send to internal addresses' };
  }

  return { valid: true };
}

// 🔒 SECURITY: Enhanced rate limit check with blocking mechanism
function checkEmailRateLimit(email: string): {
  allowed: boolean;
  reason?: string;
  retryAfter?: number;
} {
  const now = Date.now();
  const key = email.toLowerCase();
  const limit = emailRateLimit.get(key);

  // Check if email is currently blocked
  if (limit?.blocked && now < limit.resetTime) {
    const retryAfter = Math.ceil((limit.resetTime - now) / 1000);
    logger.warn(`⚠️ Email blocked due to excessive attempts: ${email}`, {
      retryAfter,
      lastAttempt: new Date(limit.lastAttempt).toISOString(),
    });
    return {
      allowed: false,
      reason: 'Rate limit exceeded - temporarily blocked',
      retryAfter,
    };
  }

  // Reset if window expired
  if (!limit || now > limit.resetTime) {
    emailRateLimit.set(key, {
      count: 1,
      resetTime: now + RATE_LIMIT_WINDOW,
      lastAttempt: now,
      blocked: false,
    });
    return { allowed: true };
  }

  // Check if limit exceeded
  if (limit.count >= RATE_LIMIT_MAX) {
    // Block the email for extended period
    limit.blocked = true;
    limit.resetTime = now + RATE_LIMIT_BLOCK_DURATION;
    limit.lastAttempt = now;

    const retryAfter = Math.ceil(RATE_LIMIT_BLOCK_DURATION / 1000);
    logger.warn(`🚫 Email rate limit exceeded, blocking: ${email}`, {
      attempts: limit.count,
      blockDuration: RATE_LIMIT_BLOCK_DURATION / 1000,
    });

    return {
      allowed: false,
      reason: `Rate limit exceeded (${limit.count} attempts in ${
        RATE_LIMIT_WINDOW / 1000
      }s)`,
      retryAfter,
    };
  }

  // Increment counter
  limit.count++;
  limit.lastAttempt = now;
  return { allowed: true };
}

// Clean up expired rate limits (call periodically)
function cleanupRateLimits(): void {
  const now = Date.now();
  for (const [email, limit] of Array.from(emailRateLimit.entries())) {
    if (now > limit.resetTime && !limit.blocked) {
      emailRateLimit.delete(email);
    }
  }
}

// Run cleanup every 5 minutes
setInterval(cleanupRateLimits, 5 * 60 * 1000);

// Email configuration from environment variables with security validation
let EMAIL_CONFIG: any = null;

async function getEmailConfig() {
  if (!EMAIL_CONFIG) {
    const settings = await getEmailProviderSettings();
    EMAIL_CONFIG = {
      host: settings.smtp_host,
      port: settings.smtp_port,
      secure: settings.smtp_secure,
      auth: {
        user: settings.smtp_user,
        pass: settings.smtp_pass,
      },
      from: settings.from_email || settings.smtp_user,
    };
  }
  return EMAIL_CONFIG;
}

// Validate email configuration security
async function validateEmailConfig(): Promise<boolean> {
  try {
    const config = await getEmailConfig();
    logger.email('🔍 Validating email config in request context:', {
      host: config.host,
      port: config.port,
      secure: config.secure,
      user: config.auth.user ? '***' : 'MISSING',
      pass: config.auth.pass ? '***' : 'MISSING',
      from: config.from,
      hasEnv: {
        SMTP_HOST: !!process.env.SMTP_HOST,
        SMTP_PORT: !!process.env.SMTP_PORT,
        SMTP_USER: !!process.env.SMTP_USER,
        SMTP_PASS: !!process.env.SMTP_PASS,
        EMAIL_FROM: !!process.env.EMAIL_FROM,
      },
    });

    const requiredVars = ['host', 'auth.user', 'auth.pass', 'from'];
    const missing = requiredVars.filter((key) => {
      const keys = key.split('.');
      let value: any = config;
      for (const k of keys) {
        value = value?.[k];
      }
      return !value || (typeof value === 'string' && value.trim() === '');
    });

    if (missing.length > 0) {
      logger.warn(
        `⚠️ Email configuration incomplete. Missing: ${missing.join(
          ', '
        )} (checked env vars and database)`
      );
      return false;
    }

    // Validate email format for from address
    if (config.from && !isValidEmail(config.from)) {
      logger.error(`❌ Invalid EMAIL_FROM format: ${config.from}`);
      return false;
    }

    // Security checks
    if (config.auth.pass && config.auth.pass.length < 8) {
      logger.warn(
        "⚠️ Email password seems too short, please verify it's correct"
      );
    }

    // Check for common insecure patterns
    if (config.auth.pass) {
      if (
        config.auth.pass.includes('password') ||
        config.auth.pass.includes('123456')
      ) {
        logger.warn('⚠️ Email password contains common insecure patterns');
      }
    }

    logger.email('✅ Email configuration validation passed in request context');
    return true;
  } catch (error) {
    logger.error('Error validating email config:', {
      error: error instanceof Error ? error.message : String(error),
    });
    return false;
  }
}

// Create reusable transporter
let transporter: nodemailer.Transporter | null = null;

async function getTransporter() {
  if (!transporter) {
    // If config is already cached and validated, use it
    if (EMAIL_CONFIG) {
      transporter = nodemailer.createTransport(EMAIL_CONFIG);
      logger.email('✅ Email transporter configured from cached config');
      return transporter;
    }

    // Validate email configuration before creating transporter
    if (!(await validateEmailConfig())) {
      logger.warn(
        '⚠️  Email notifications disabled: Invalid or incomplete email configuration'
      );
      return null;
    }

    const config = await getEmailConfig();
    transporter = nodemailer.createTransport(config);
    logger.email('✅ Email transporter configured and validated');
  }
  return transporter;
}

// Base URL for bug links
const BASE_URL = process.env.BASE_URL || 'http://localhost:5000';

// Get unified email template from database or use default
async function getUnifiedEmailTemplate(
  notification: Notification,
  recipientName: string,
  bugNumber?: number,
  bugData?: any
): Promise<{ subject: string; html: string; text: string }> {
  const bugUrl = notification.bugId
    ? `${BASE_URL}/bugs/${notification.bugId}`
    : BASE_URL;

  // Default template data with XSS protection
  const templateData = {
    user_name: escapeHtml(recipientName),
    project_name: escapeHtml(bugData?.project_name || 'TrackWISE'),
    bug_title: escapeHtml(bugData?.title || notification.title || 'Bug Update'),
    bug_id: escapeHtml(String(bugNumber || notification.bugId || '')),
    bug_status: escapeHtml(bugData?.status || 'Unknown'),
    bug_summary: escapeHtml(bugData?.description || notification.message || ''),
    assigned_user: escapeHtml(bugData?.assigned_to || 'Unassigned'),
    priority: escapeHtml(bugData?.priority || 'Medium'),
    severity: escapeHtml(bugData?.severity || 'Medium'),
    report_date: escapeHtml(
      bugData?.created_at
        ? new Date(bugData.created_at).toLocaleDateString()
        : new Date().toLocaleDateString()
    ),
    notification_message: sanitizeEmailContent(notification.message),
    bug_link: bugUrl,
    app_url: BASE_URL,
    current_year: new Date().getFullYear().toString(),
  };

  try {
    // Try to get template from database
    const { dbStorage } = await import('./storage-db');
    const dbTemplates = await dbStorage.getEmailTemplates();

    if (
      dbTemplates &&
      dbTemplates.unified_subject &&
      dbTemplates.unified_body
    ) {
      // Use database template
      let subject = dbTemplates.unified_subject;
      let html = dbTemplates.unified_body;
      let text = dbTemplates.unified_text || '';

      // Replace template variables
      Object.entries(templateData).forEach(([key, value]) => {
        const regex = new RegExp(`\\{${key}\\}`, 'g');
        subject = subject.replace(regex, value);
        html = html.replace(regex, value);
        text = text.replace(regex, value);
      });

      return { subject, html, text };
    }
  } catch (error) {
    logger.warn(
      'Could not load email template from database, using default:',
      error
    );
  }

  // Fallback to default template
  const subject = `TrackWISE — Bug Notification: ${templateData.bug_title}`;

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; background-color: #ffffff;">
      <div style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); padding: 30px; border-radius: 12px; margin-bottom: 20px; color: white;">
        <h1 style="margin: 0; font-size: 24px; font-weight: 600; text-align: center;">TrackWISE — Bug Notification</h1>
      </div>

      <div style="background: #f8f9fa; padding: 25px; border-radius: 8px; margin-bottom: 20px; border-left: 4px solid #667eea;">
        <p style="margin: 0 0 15px 0; font-size: 16px; color: #333;"><strong>Hello ${templateData.user_name},</strong></p>

        <div style="background: white; padding: 20px; border-radius: 6px; border: 1px solid #e9ecef;">
          <p style="margin: 0 0 10px 0; font-size: 14px; color: #6c757d;"><strong>Project:</strong> ${templateData.project_name} | <strong>Bug:</strong> ${templateData.bug_title} (ID: ${templateData.bug_id}) | <strong>Status:</strong> ${templateData.bug_status}</p>

          <p style="margin: 0 0 10px 0; font-size: 14px;"><strong>Summary:</strong> ${templateData.bug_summary}</p>
          <p style="margin: 0 0 10px 0; font-size: 14px;"><strong>Assigned to:</strong> ${templateData.assigned_user}</p>
          <p style="margin: 0 0 15px 0; font-size: 14px;"><strong>Priority:</strong> ${templateData.priority} | <strong>Severity:</strong> ${templateData.severity}</p>
          <p style="margin: 0 0 15px 0; font-size: 14px;"><strong>Reported on:</strong> ${templateData.report_date}</p>

          <p style="margin: 0; font-size: 14px; color: #495057;">${templateData.notification_message}</p>
        </div>

        <div style="text-align: center; margin: 25px 0;">
          <a href="${templateData.bug_link}" style="display: inline-block; padding: 12px 24px; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; text-decoration: none; border-radius: 6px; font-weight: 500; font-size: 16px;">View Bug Details</a>
        </div>
      </div>

      <div style="text-align: center; color: #6c757d; font-size: 12px; border-top: 1px solid #e9ecef; padding-top: 20px;">
        <p style="margin: 0 0 10px 0;">— Sent automatically by TrackWISE</p>
        <p style="margin: 0 0 10px 0;">© ${templateData.current_year} TrackWISE.</p>
        <p style="margin: 0;"><a href="${templateData.app_url}" style="color: #667eea; text-decoration: none;">Manage bugs faster at ${templateData.app_url}</a></p>
      </div>
    </div>
  `;

  const text = `
TrackWISE — Bug Notification

Project: ${templateData.project_name} | Bug: ${templateData.bug_title} (ID: ${templateData.bug_id}) | Status: ${templateData.bug_status}

Summary: ${templateData.bug_summary}
Assigned to: ${templateData.assigned_user}
Priority: ${templateData.priority} | Severity: ${templateData.severity}
Reported on: ${templateData.report_date}

${templateData.notification_message}

View bug details: ${templateData.bug_link}
— Sent automatically by TrackWISE

© ${templateData.current_year} TrackWISE.

Manage bugs faster at ${templateData.app_url}
  `;

  return { subject, html, text };
}

// Send email notification
export async function sendEmailNotification(
  recipientEmail: string,
  recipientName: string,
  notification: Notification,
  bugNumber?: number,
  bugData?: any
): Promise<boolean> {
  // 🔒 SECURITY: Enhanced email validation
  const emailValidation = isValidEmail(recipientEmail);
  if (!emailValidation.valid) {
    logger.error(`❌ Invalid email: ${recipientEmail}`, {
      reason: emailValidation.reason,
    });
    await logEmailAttempt({
      recipientEmail,
      recipientName,
      subject: notification.title,
      notificationType: notification.type,
      status: 'failed',
      errorMessage: `Invalid email format: ${emailValidation.reason}`,
      sentAt: new Date(),
    });
    return false;
  }

  // Check if email is bouncing
  if (await isEmailBouncing(recipientEmail)) {
    logger.warn(`⚠️ Skipping email to bouncing address: ${recipientEmail}`);
    await logEmailAttempt({
      recipientEmail,
      recipientName,
      subject: notification.title,
      notificationType: notification.type,
      status: 'failed',
      errorMessage: 'Email address is bouncing',
      sentAt: new Date(),
    });
    return false;
  }

  // 🔒 SECURITY: Enhanced rate limit check
  const rateLimitCheck = checkEmailRateLimit(recipientEmail);
  if (!rateLimitCheck.allowed) {
    logger.warn(`⚠️ Email rate limit: ${recipientEmail}`, {
      reason: rateLimitCheck.reason,
      retryAfter: rateLimitCheck.retryAfter,
    });
    await logEmailAttempt({
      recipientEmail,
      recipientName,
      subject: notification.title,
      notificationType: notification.type,
      status: 'failed',
      errorMessage: rateLimitCheck.reason || 'Rate limit exceeded',
      sentAt: new Date(),
    });
    return false;
  }

  const transport = await getTransporter();

  // Skip if email not configured
  if (!transport) {
    logger.email(
      `📧 Email skipped (not configured): ${notification.type} to ${recipientEmail}`
    );
    return false;
  }

  try {
    const { subject, html, text } = await getUnifiedEmailTemplate(
      notification,
      recipientName,
      bugNumber,
      bugData
    );

    const config = await getEmailConfig();
    const info = await transport.sendMail({
      from: `"TrackWise" <${config.from}>`,
      to: recipientEmail,
      subject,
      html,
      text,
    });

    // Log successful send
    await logEmailAttempt({
      recipientEmail,
      recipientName,
      subject,
      notificationType: notification.type,
      status: 'sent',
      messageId: info.messageId,
      sentAt: new Date(),
    });

    logger.email(
      `✅ Email sent: ${notification.type} to ${recipientEmail} (${info.messageId})`
    );
    return true;
  } catch (error) {
    // Log failed send
    await logEmailAttempt({
      recipientEmail,
      recipientName,
      subject: notification.title,
      notificationType: notification.type,
      status: 'failed',
      errorMessage: error instanceof Error ? error.message : 'Unknown error',
      sentAt: new Date(),
    });

    logger.error(`❌ Email failed: ${notification.type} to ${recipientEmail}`, {
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    return false;
  }
}

// Send email notification with retry logic
export async function sendEmailWithRetry(
  recipientEmail: string,
  recipientName: string,
  notification: Notification,
  bugNumber?: number,
  bugData?: any,
  maxRetries: number = 3
): Promise<boolean> {
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    const success = await sendEmailNotification(
      recipientEmail,
      recipientName,
      notification,
      bugNumber,
      bugData
    );

    if (success) {
      return true;
    }

    if (attempt < maxRetries) {
      // Wait before retry (exponential backoff)
      const delay = Math.pow(2, attempt) * 1000; // 2s, 4s, 8s
      logger.email(
        `⏳ Retrying email in ${delay / 1000}s... (attempt ${
          attempt + 1
        }/${maxRetries})`
      );
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }

  logger.error(
    `❌ Email failed after ${maxRetries} attempts: ${recipientEmail}`
  );
  return false;
}

// Send raw email (for testing and custom emails)
export async function sendRawEmail(options: {
  to: string;
  subject: string;
  html?: string;
  text?: string;
}): Promise<boolean> {
  // 🔒 SECURITY: Enhanced email validation
  const emailValidation = isValidEmail(options.to);
  if (!emailValidation.valid) {
    logger.error(`❌ Invalid email: ${options.to}`, {
      reason: emailValidation.reason,
    });
    await logEmailAttempt({
      recipientEmail: options.to,
      recipientName: 'Unknown',
      subject: options.subject,
      notificationType: 'raw_email',
      status: 'failed',
      errorMessage: `Invalid email format: ${emailValidation.reason}`,
      sentAt: new Date(),
    });
    return false;
  }

  // Check if email is bouncing
  if (await isEmailBouncing(options.to)) {
    logger.warn(`⚠️ Skipping email to bouncing address: ${options.to}`);
    await logEmailAttempt({
      recipientEmail: options.to,
      recipientName: 'Unknown',
      subject: options.subject,
      notificationType: 'raw_email',
      status: 'failed',
      errorMessage: 'Email address is bouncing',
      sentAt: new Date(),
    });
    return false;
  }

  // 🔒 SECURITY: Enhanced rate limit check
  const rateLimitCheck = checkEmailRateLimit(options.to);
  if (!rateLimitCheck.allowed) {
    logger.warn(`⚠️ Email rate limit: ${options.to}`, {
      reason: rateLimitCheck.reason,
      retryAfter: rateLimitCheck.retryAfter,
    });
    await logEmailAttempt({
      recipientEmail: options.to,
      recipientName: 'Unknown',
      subject: options.subject,
      notificationType: 'raw_email',
      status: 'failed',
      errorMessage: rateLimitCheck.reason || 'Rate limit exceeded',
      sentAt: new Date(),
    });
    return false;
  }

  // 🔒 SECURITY: Sanitize HTML content if provided
  const sanitizedHtml = options.html
    ? sanitizeEmailContent(options.html)
    : undefined;

  const transport = await getTransporter();

  // Skip if email not configured
  if (!transport) {
    logger.email(`📧 Email skipped (not configured): to ${options.to}`);
    return false;
  }

  try {
    const config = await getEmailConfig();
    const info = await transport.sendMail({
      from: `"TrackWise" <${config.from}>`,
      to: options.to,
      subject: options.subject,
      html: sanitizedHtml,
      text: options.text,
    });

    // Log successful send
    await logEmailAttempt({
      recipientEmail: options.to,
      recipientName: 'Unknown',
      subject: options.subject,
      notificationType: 'raw_email',
      status: 'sent',
      messageId: info.messageId,
      sentAt: new Date(),
    });

    logger.email(`✅ Raw email sent to ${options.to} (${info.messageId})`);
    return true;
  } catch (error) {
    // Log failed send
    await logEmailAttempt({
      recipientEmail: options.to,
      recipientName: 'Unknown',
      subject: options.subject,
      notificationType: 'raw_email',
      status: 'failed',
      errorMessage: error instanceof Error ? error.message : 'Unknown error',
      sentAt: new Date(),
    });

    logger.error(`❌ Raw email failed to ${options.to}`, {
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    return false;
  }
}

// Verify email configuration
export async function verifyEmailConfig(): Promise<boolean> {
  logger.email('🔍 Starting email config verification...');
  // First validate configuration
  if (!(await validateEmailConfig())) {
    logger.error('❌ Email config validation failed');
    return false;
  }

  logger.email('✅ Email config validation passed, getting transporter...');
  const transport = await getTransporter();

  if (!transport) {
    logger.error('❌ Failed to get email transporter');
    return false;
  }

  logger.email('✅ Got email transporter, checking NODE_ENV...');
  // In development, skip actual SMTP verification to avoid timeouts
  if (process.env.NODE_ENV === 'development') {
    logger.email(
      '✅ Email configuration validated (skipping SMTP verification in development)'
    );
    return true;
  }

  try {
    logger.email('🔍 Verifying SMTP connection...');
    await transport.verify();
    logger.email('✅ Email configuration verified successfully');
    return true;
  } catch (error) {
    logger.error('❌ Email configuration verification failed:', {
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    return false;
  }
}

// MailerSend API Configuration
const MAILERSEND_CONFIG = {
  apiKey: process.env.MAILERSEND_API_KEY,
  baseUrl: process.env.MAILERSEND_BASE_URL || 'https://api.mailersend.com/v1',
  fromEmail: process.env.MAILERSEND_FROM_EMAIL || process.env.EMAIL_FROM,
  fromName: process.env.MAILERSEND_FROM_NAME || 'TrackWise',
  templates: {
    bug_assigned: process.env.MAILERSEND_TEMPLATE_BUG_ASSIGNED,
    bug_status_changed: process.env.MAILERSEND_TEMPLATE_BUG_STATUS_CHANGED,
    bug_commented: process.env.MAILERSEND_TEMPLATE_BUG_COMMENTED,
    bug_created: process.env.MAILERSEND_TEMPLATE_BUG_CREATED,
    bug_updated: process.env.MAILERSEND_TEMPLATE_BUG_UPDATED,
    test_email: process.env.MAILERSEND_TEMPLATE_TEST_EMAIL,
  },
};

// Get email provider settings from database (fallback to env vars)
async function getEmailProviderSettings() {
  try {
    const { dbStorage } = await import('./storage-db');
    const dbSettings = await dbStorage.getEmailProviderSettings();

    logger.email('📋 Database settings retrieved:', {
      provider: dbSettings?.provider,
      smtp_host: dbSettings?.smtp_host ? '***' : 'empty',
      smtp_port: dbSettings?.smtp_port,
      smtp_user: dbSettings?.smtp_user ? '***' : 'empty',
      smtp_pass: dbSettings?.smtp_pass ? '***' : 'empty',
      from_email: dbSettings?.from_email ? '***' : 'empty',
    });

    // Merge database settings with environment variables (database takes precedence)
    const merged = {
      provider: dbSettings?.provider || 'smtp',
      smtp_host: dbSettings?.smtp_host || process.env.SMTP_HOST || '',
      smtp_port: parseInt(
        dbSettings?.smtp_port || process.env.SMTP_PORT || '587'
      ),
      smtp_secure:
        dbSettings?.smtp_secure || process.env.SMTP_SECURE === 'true' || false,
      smtp_user: dbSettings?.smtp_user || process.env.SMTP_USER || '',
      smtp_pass: dbSettings?.smtp_pass || process.env.SMTP_PASS || '',
      mailersend_api_key:
        dbSettings?.api_key ||
        dbSettings?.mailersend_api_key ||
        process.env.MAILERSEND_API_KEY ||
        '',
      mailersend_base_url:
        dbSettings?.mailersend_base_url ||
        process.env.MAILERSEND_BASE_URL ||
        'https://api.mailersend.com/v1',
      mailersend_from_email:
        dbSettings?.mailersend_from_email ||
        process.env.MAILERSEND_FROM_EMAIL ||
        process.env.EMAIL_FROM ||
        '',
      mailersend_from_name:
        dbSettings?.mailersend_from_name ||
        process.env.MAILERSEND_FROM_NAME ||
        'TrackWise',
      mailersend_template_bug_assigned:
        dbSettings?.mailersend_template_bug_assigned || '',
      mailersend_template_bug_status_changed:
        dbSettings?.mailersend_template_bug_status_changed || '',
      mailersend_template_bug_commented:
        dbSettings?.mailersend_template_bug_commented || '',
      mailersend_template_bug_created:
        dbSettings?.mailersend_template_bug_created || '',
      mailersend_template_bug_updated:
        dbSettings?.mailersend_template_bug_updated || '',
      mailersend_template_test_email:
        dbSettings?.mailersend_template_test_email || '',
      from_email: dbSettings?.from_email || process.env.EMAIL_FROM || '',
      from_name: dbSettings?.from_name || 'TrackWise',
    };

    logger.email('📋 Merged settings:', {
      provider: merged.provider,
      smtp_host: merged.smtp_host ? '***' : 'empty',
      smtp_port: merged.smtp_port,
      smtp_user: merged.smtp_user ? '***' : 'empty',
      smtp_pass: merged.smtp_pass ? '***' : 'empty',
      mailersend_api_key: merged.mailersend_api_key ? '***' : 'empty',
      mailersend_from_email: merged.mailersend_from_email ? '***' : 'empty',
      from_email: merged.from_email ? '***' : 'empty',
    });

    return merged;
  } catch (error) {
    logger.warn(
      'Could not load email provider settings from database, using environment variables only:',
      { error: error instanceof Error ? error.message : 'Unknown error' }
    );
    // Fallback to environment variables only
    const fallback = {
      provider: 'smtp',
      smtp_host: process.env.SMTP_HOST || '',
      smtp_port: parseInt(process.env.SMTP_PORT || '587'),
      smtp_secure: process.env.SMTP_SECURE === 'true',
      smtp_user: process.env.SMTP_USER || '',
      smtp_pass: process.env.SMTP_PASS || '',
      mailersend_api_key: process.env.MAILERSEND_API_KEY || '',
      mailersend_base_url:
        process.env.MAILERSEND_BASE_URL || 'https://api.mailersend.com/v1',
      mailersend_from_email:
        process.env.MAILERSEND_FROM_EMAIL || process.env.EMAIL_FROM || '',
      mailersend_from_name: process.env.MAILERSEND_FROM_NAME || 'TrackWise',
      mailersend_template_bug_assigned: '',
      mailersend_template_bug_status_changed: '',
      mailersend_template_bug_commented: '',
      mailersend_template_bug_created: '',
      mailersend_template_bug_updated: '',
      mailersend_template_test_email: '',
      from_email: process.env.EMAIL_FROM || '',
      from_name: 'TrackWise',
    };

    logger.email('📋 Fallback settings (env only):', {
      smtp_host: fallback.smtp_host ? '***' : 'empty',
      smtp_port: fallback.smtp_port,
      smtp_user: fallback.smtp_user ? '***' : 'empty',
      smtp_pass: fallback.smtp_pass ? '***' : 'empty',
      mailersend_api_key: fallback.mailersend_api_key ? '***' : 'empty',
      from_email: fallback.from_email ? '***' : 'empty',
    });

    return fallback;
  }
}

export async function getEmailConfigurationStatus(): Promise<{
  configured: boolean;
  smtpConfigured: boolean;
  mailerSendConfigured: boolean;
  missingSmtp: string[];
  missingMailerSend: string[];
}> {
  logger.email(
    '🔍 getEmailConfigurationStatus: Checking email configuration...'
  );
  const settings = await getEmailProviderSettings();
  logger.email('🔍 getEmailConfigurationStatus: Retrieved settings:', {
    provider: settings.provider,
    smtp_host: settings.smtp_host ? '[SET]' : '[NOT SET]',
    smtp_user: settings.smtp_user ? '[SET]' : '[NOT SET]',
    smtp_pass: settings.smtp_pass ? '[SET]' : '[NOT SET]',
    mailersend_api_key: settings.mailersend_api_key ? '[SET]' : '[NOT SET]',
    mailersend_from_email: settings.mailersend_from_email
      ? '[SET]'
      : '[NOT SET]',
  });

  const missingMailerSend: string[] = [];
  if (!settings.mailersend_api_key) {
    missingMailerSend.push('MAILERSEND_API_KEY');
  }
  if (!settings.mailersend_from_email) {
    missingMailerSend.push('MAILERSEND_FROM_EMAIL');
  }

  const missingSmtp: string[] = [];
  if (!settings.smtp_host) {
    missingSmtp.push('SMTP_HOST');
  }
  if (!settings.smtp_user) {
    missingSmtp.push('SMTP_USER');
  }
  if (!settings.smtp_pass) {
    missingSmtp.push('SMTP_PASS');
  }
  if (!settings.from_email && !settings.smtp_user) {
    missingSmtp.push('EMAIL_FROM');
  }

  const mailerSendConfigured = missingMailerSend.length === 0;
  const smtpConfigured = missingSmtp.length === 0;

  const result = {
    configured: mailerSendConfigured || smtpConfigured,
    smtpConfigured,
    mailerSendConfigured,
    missingSmtp,
    missingMailerSend,
  };

  logger.email('🔍 getEmailConfigurationStatus: Result:', result);
  return result;
}

// Validate MailerSend API configuration
async function validateMailerSendConfig(): Promise<boolean> {
  try {
    const settings = await getEmailProviderSettings();

    if (!settings.mailersend_api_key) {
      logger.warn(
        '⚠️ MailerSend API key not configured (checked env vars and database)'
      );
      return false;
    }

    if (!settings.mailersend_from_email) {
      logger.warn(
        '⚠️ MailerSend from email not configured (checked env vars and database)'
      );
      return false;
    }

    return true;
  } catch (error) {
    logger.error('Error validating MailerSend config:', { error });
    return false;
  }
}

// Send email using MailerSend API with templates
export async function sendMailerSendEmail(
  recipientEmail: string,
  recipientName: string,
  notification: Notification,
  bugNumber?: number,
  bugData?: any
): Promise<boolean> {
  // Validate email format
  if (!isValidEmail(recipientEmail)) {
    logger.error(`❌ Invalid email format: ${recipientEmail}`);
    await logEmailAttempt({
      recipientEmail,
      recipientName,
      subject: notification.title,
      notificationType: notification.type,
      status: 'failed',
      errorMessage: 'Invalid email format',
      sentAt: new Date(),
    });
    return false;
  }

  // Check if email is bouncing
  if (await isEmailBouncing(recipientEmail)) {
    logger.warn(`⚠️ Skipping email to bouncing address: ${recipientEmail}`);
    await logEmailAttempt({
      recipientEmail,
      recipientName,
      subject: notification.title,
      notificationType: notification.type,
      status: 'failed',
      errorMessage: 'Email address is bouncing',
      sentAt: new Date(),
    });
    return false;
  }

  // Check rate limit
  if (!checkEmailRateLimit(recipientEmail)) {
    logger.warn(`⚠️ Email rate limit exceeded for: ${recipientEmail}`);
    await logEmailAttempt({
      recipientEmail,
      recipientName,
      subject: notification.title,
      notificationType: notification.type,
      status: 'failed',
      errorMessage: 'Rate limit exceeded',
      sentAt: new Date(),
    });
    return false;
  }

  // Validate MailerSend config
  if (!(await validateMailerSendConfig())) {
    logger.warn('⚠️ MailerSend API not configured, falling back to SMTP');
    return sendEmailNotification(
      recipientEmail,
      recipientName,
      notification,
      bugNumber
    );
  }

  try {
    const settings = await getEmailProviderSettings();

    // Get template ID for notification type
    const templateId = settings.mailersend_template_bug_assigned; // For now, use a default template

    if (!templateId) {
      logger.warn(
        `⚠️ No template configured for ${notification.type}, falling back to SMTP`
      );
      return sendEmailNotification(
        recipientEmail,
        recipientName,
        notification,
        bugNumber
      );
    }

    // Prepare personalization data with unified template variables
    const personalization = [
      {
        email: recipientEmail,
        data: {
          recipient_name: recipientName,
          project_name: bugData?.project_name || 'TrackWISE',
          bug_title: bugData?.title || notification.title || 'Bug Update',
          bug_id: bugNumber || notification.bugId || '',
          bug_status: bugData?.status || 'Unknown',
          bug_summary: bugData?.description || notification.message || '',
          assigned_user: bugData?.assigned_to || 'Unassigned',
          priority: bugData?.priority || 'Medium',
          severity: bugData?.severity || 'Medium',
          report_date: bugData?.created_at
            ? new Date(bugData.created_at).toLocaleDateString()
            : new Date().toLocaleDateString(),
          notification_message: sanitizeEmailContent(notification.message),
          bug_link: notification.bugId
            ? `${BASE_URL}/bugs/${notification.bugId}`
            : BASE_URL,
          app_url: BASE_URL,
          current_year: new Date().getFullYear().toString(),
          notification_type: notification.type,
          app_name: 'TrackWise',
          base_url: BASE_URL,
        },
      },
    ];

    // Prepare API request
    const fromEmail = settings.mailersend_from_email || settings.from_email;
    if (!fromEmail) {
      throw new Error('No from email configured for MailerSend');
    }

    const requestBody = {
      from: {
        email: fromEmail,
        name: settings.mailersend_from_name,
      },
      to: [
        {
          email: recipientEmail,
          name: recipientName,
        },
      ],
      template_id: templateId,
      personalization: personalization,
    };

    // Send email via MailerSend API
    const response = await fetch(`${settings.mailersend_base_url}/email`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${settings.mailersend_api_key}`,
      },
      body: JSON.stringify(requestBody),
    });

    if (!response.ok) {
      const errorData = await response.text();
      throw new Error(`MailerSend API error: ${response.status} ${errorData}`);
    }

    const result = await response.json();

    // Log successful send
    await logEmailAttempt({
      recipientEmail,
      recipientName,
      subject: notification.title,
      notificationType: notification.type,
      status: 'sent',
      messageId: result.message_id || `ms-${Date.now()}`,
      sentAt: new Date(),
    });

    logger.email(
      `✅ MailerSend email sent: ${notification.type} to ${recipientEmail} (${result.message_id})`
    );
    return true;
  } catch (error) {
    // Log failed send
    await logEmailAttempt({
      recipientEmail,
      recipientName,
      subject: notification.title,
      notificationType: notification.type,
      status: 'failed',
      errorMessage: error instanceof Error ? error.message : 'Unknown error',
      sentAt: new Date(),
    });

    logger.error(
      `❌ MailerSend email failed: ${notification.type} to ${recipientEmail}`,
      { error }
    );

    // Fallback to SMTP if API fails
    logger.email('🔄 Falling back to SMTP email...');
    return sendEmailNotification(
      recipientEmail,
      recipientName,
      notification,
      bugNumber
    );
  }
}

// Send raw email using MailerSend API (for testing)
export async function sendMailerSendRawEmail(options: {
  to: string;
  subject: string;
  html?: string;
  text?: string;
}): Promise<boolean> {
  // Validate email format
  if (!isValidEmail(options.to)) {
    logger.error(`❌ Invalid email format: ${options.to}`);
    await logEmailAttempt({
      recipientEmail: options.to,
      recipientName: 'Unknown',
      subject: options.subject,
      notificationType: 'raw_email',
      status: 'failed',
      errorMessage: 'Invalid email format',
      sentAt: new Date(),
    });
    return false;
  }

  // Check if email is bouncing
  if (await isEmailBouncing(options.to)) {
    logger.warn(`⚠️ Skipping email to bouncing address: ${options.to}`);
    await logEmailAttempt({
      recipientEmail: options.to,
      recipientName: 'Unknown',
      subject: options.subject,
      notificationType: 'raw_email',
      status: 'failed',
      errorMessage: 'Email address is bouncing',
      sentAt: new Date(),
    });
    return false;
  }

  // Check rate limit
  if (!checkEmailRateLimit(options.to)) {
    logger.warn(`⚠️ Email rate limit exceeded for: ${options.to}`);
    await logEmailAttempt({
      recipientEmail: options.to,
      recipientName: 'Unknown',
      subject: options.subject,
      notificationType: 'raw_email',
      status: 'failed',
      errorMessage: 'Rate limit exceeded',
      sentAt: new Date(),
    });
    return false;
  }

  // Validate MailerSend config
  if (!(await validateMailerSendConfig())) {
    logger.warn('⚠️ MailerSend API not configured, falling back to SMTP');
    return sendRawEmail(options);
  }

  try {
    const settings = await getEmailProviderSettings();

    // Use test email template if available, otherwise send raw
    const templateId = settings.mailersend_template_test_email;

    let requestBody: any;

    if (templateId) {
      // Use template
      requestBody = {
        from: {
          email: settings.mailersend_from_email,
          name: settings.mailersend_from_name,
        },
        to: [
          {
            email: options.to,
            name: 'Test Recipient',
          },
        ],
        template_id: templateId,
        personalization: [
          {
            email: options.to,
            data: {
              subject: options.subject,
              message:
                options.html || options.text || 'Test email from TrackWise',
              app_name: 'TrackWise',
              base_url: BASE_URL,
            },
          },
        ],
      };
    } else {
      // Send raw email - use from_email as fallback if mailersend_from_email is empty
      const fromEmail = settings.mailersend_from_email || settings.from_email;
      if (!fromEmail) {
        throw new Error('No from email configured for MailerSend');
      }

      requestBody = {
        from: {
          email: fromEmail,
          name: settings.mailersend_from_name,
        },
        to: [
          {
            email: options.to,
          },
        ],
        subject: options.subject,
        html: options.html ? sanitizeEmailContent(options.html) : undefined,
        text: options.text,
      };
    }

    // Send email via MailerSend API
    logger.email('📧 MailerSend raw email API request:', {
      url: `${settings.mailersend_base_url}/email`,
      from: requestBody.from,
      to: requestBody.to,
      subject: requestBody.subject,
      hasHtml: !!requestBody.html,
      hasText: !!requestBody.text,
      hasTemplate: !!requestBody.template_id,
    });

    const response = await fetch(`${settings.mailersend_base_url}/email`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${settings.mailersend_api_key}`,
      },
      body: JSON.stringify(requestBody),
    });

    logger.email('📧 MailerSend raw email API response:', {
      status: response.status,
      statusText: response.statusText,
      ok: response.ok,
    });

    if (!response.ok) {
      const errorData = await response.text();
      logger.email('📧 MailerSend raw email API error response:', {
        errorData,
      });
      throw new Error(`MailerSend API error: ${response.status} ${errorData}`);
    }

    const result = await response.json();

    // Log successful send
    await logEmailAttempt({
      recipientEmail: options.to,
      recipientName: 'Unknown',
      subject: options.subject,
      notificationType: 'raw_email',
      status: 'sent',
      messageId: result.message_id || `ms-${Date.now()}`,
      sentAt: new Date(),
    });

    logger.email(
      `✅ MailerSend raw email sent to ${options.to} (${result.message_id})`
    );
    return true;
  } catch (error) {
    // Log failed send
    await logEmailAttempt({
      recipientEmail: options.to,
      recipientName: 'Unknown',
      subject: options.subject,
      notificationType: 'raw_email',
      status: 'failed',
      errorMessage: error instanceof Error ? error.message : 'Unknown error',
      sentAt: new Date(),
    });

    logger.error(`❌ MailerSend raw email failed to ${options.to}`, { error });

    // Fallback to SMTP if API fails
    logger.email('🔄 Falling back to SMTP email...');
    return sendRawEmail(options);
  }
}

// Determine which email provider to use (API preferred, SMTP fallback)
export async function sendEmailNotificationSmart(
  recipientEmail: string,
  recipientName: string,
  notification: Notification,
  bugNumber?: number,
  bugData?: any
): Promise<boolean> {
  // Try MailerSend API first if configured
  if (await validateMailerSendConfig()) {
    return sendMailerSendEmail(
      recipientEmail,
      recipientName,
      notification,
      bugNumber,
      bugData
    );
  }

  // Fallback to SMTP
  return sendEmailNotification(
    recipientEmail,
    recipientName,
    notification,
    bugNumber,
    bugData
  );
}

// Determine which raw email provider to use (API preferred, SMTP fallback)
export async function sendRawEmailSmart(options: {
  to: string;
  subject: string;
  html?: string;
  text?: string;
}): Promise<boolean> {
  logger.email('📧 sendRawEmailSmart called for:', { recipient: options.to });

  // Try MailerSend API first if configured
  const mailerSendValid = await validateMailerSendConfig();
  logger.email('📧 MailerSend config valid:', { valid: mailerSendValid });

  if (mailerSendValid) {
    logger.email('📧 Trying MailerSend API first...');
    const result = await sendMailerSendRawEmail(options);
    if (result) {
      logger.email('📧 MailerSend succeeded');
      return true;
    }
    logger.email('📧 MailerSend failed, falling back to SMTP...');
  } else {
    logger.email('📧 MailerSend not configured, using SMTP...');
  }

  // Fallback to SMTP
  logger.email('📧 Calling sendRawEmail (SMTP)...');
  const smtpResult = await sendRawEmail(options);
  logger.email('📧 SMTP result:', { success: smtpResult });
  return smtpResult;
}

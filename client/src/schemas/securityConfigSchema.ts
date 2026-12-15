import { z } from 'zod';

/**
 * IP address validation with CIDR support
 * Prevents injection attacks and validates format
 */
const ipAddressSchema = z
  .string()
  .refine(
    (ip) => {
      // Support IPv4, IPv6, and CIDR notation
      const ipv4Regex = /^(\d{1,3}\.){3}\d{1,3}(\/\d{1,2})?$/;
      const ipv6Regex = /^([0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}(\/\d{1,3})?$/;

      if (!ipv4Regex.test(ip) && !ipv6Regex.test(ip)) return false;

      // Validate IPv4 octets (0-255)
      if (ipv4Regex.test(ip)) {
        const octets = ip.split('/')[0].split('.');
        return octets.every((octet) => {
          const num = parseInt(octet, 10);
          return num >= 0 && num <= 255;
        });
      }

      return true;
    },
    { message: 'Invalid IP address format' }
  )
  .transform((ip) => ip.trim());

export const securityConfigSchema = z.object({
  // Session settings
  sessionTimeout: z.number().int().min(5).max(480),

  // Login protection
  maxLoginAttempts: z.number().int().min(3).max(10),
  lockoutDuration: z.number().int().min(5).max(60),
  requireMfa: z.boolean(),

  // Password policy
  passwordMinLength: z.number().int().min(6).max(32),
  passwordRequireUppercase: z.boolean(),
  passwordRequireLowercase: z.boolean(),
  passwordRequireNumbers: z.boolean(),
  passwordRequireSymbols: z.boolean(),

  // Access control
  ipWhitelist: z.array(ipAddressSchema).max(100, 'Maximum 100 IPs allowed'),
  ipBlacklist: z.array(ipAddressSchema).max(100, 'Maximum 100 IPs allowed'),

  // Rate limiting
  enableRateLimiting: z.boolean(),
  rateLimit: z.number().int().min(10).max(1000),

  // Audit logging
  enableAuditLog: z.boolean(),
  auditLogRetention: z.number().int().min(30).max(365),
});

export type SecurityConfig = z.infer<typeof securityConfigSchema>;

/**
 * XSS prevention: sanitize IP input before validation
 */
export function sanitizeIpInput(input: string): string {
  return input
    .replace(/[<>"']/g, '') // Remove HTML special chars
    .trim()
    .slice(0, 45); // Max IPv6 length + CIDR
}

/**
 * Sanitize search input to prevent injection attacks
 */
export function sanitizeSearchInput(input: string): string {
  return input
    .replace(/[<>"']/g, '') // XSS prevention
    .trim()
    .slice(0, 100); // Prevent injection via long strings
}

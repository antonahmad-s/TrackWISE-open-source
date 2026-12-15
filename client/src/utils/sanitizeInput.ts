/**
 * Input sanitization utilities for security
 * Prevents XSS and validates user input
 */

/**
 * Sanitize string input by removing HTML tags and limiting length
 */
export function sanitizeString(input: string, maxLength = 500): string {
  if (!input) return '';

  // Remove HTML tags using regex
  const withoutHtml = input.replace(/<[^>]*>/g, '');

  // Trim whitespace and limit length
  return withoutHtml.trim().slice(0, maxLength);
}

/**
 * Sanitize and validate number input
 */
export function sanitizeNumber(
  input: any,
  min?: number,
  max?: number
): number | null {
  const parsed = Number(input);

  if (isNaN(parsed)) return null;
  if (min !== undefined && parsed < min) return min;
  if (max !== undefined && parsed > max) return max;

  return parsed;
}

/**
 * Sanitize and validate date input
 */
export function sanitizeDate(input: any, min?: Date, max?: Date): Date | null {
  const date = new Date(input);

  if (isNaN(date.getTime())) return null;
  if (min && date < min) return min;
  if (max && date > max) return max;

  return date;
}

/**
 * Escape special regex characters in a string
 */
export function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

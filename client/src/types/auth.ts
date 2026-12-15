/**
 * Authentication logs type definitions
 * Used by AuthLogs component for type safety and runtime validation
 */

export interface AuthLog {
  id: number;
  userId?: number;
  userEmail?: string;
  action: 'login' | 'logout' | 'token-refresh' | 'password-reset';
  success: boolean;
  ipAddress: string;
  userAgent?: string;
  failureReason?: string;
  createdAt: string;
}

export interface AuthLogFilters {
  action?: 'all' | 'login' | 'logout' | 'token-refresh';
  success?: boolean;
  search?: string;
}

export interface AuthLogStats {
  total: number;
  successful: number;
  failed: number;
  successRate: number;
}

/**
 * Sanitize search input to prevent XSS attacks
 * @param input - Raw user input string
 * @returns Sanitized string safe for API transmission
 */
export function sanitizeSearchInput(input: string): string {
  return input
    .replace(/[<>"']/g, '') // Remove HTML special characters
    .trim()
    .slice(0, 100); // Limit length to prevent DoS
}

/**
 * Get action display name
 */
export function getActionDisplayName(action: string): string {
  const displayNames: Record<string, string> = {
    login: 'Login',
    logout: 'Logout',
    'token-refresh': 'Token Refresh',
    'password-reset': 'Password Reset',
  };
  return displayNames[action] || action;
}

/**
 * Format timestamp for display
 */
export function formatLogTimestamp(timestamp: string): string {
  return new Date(timestamp).toLocaleString();
}

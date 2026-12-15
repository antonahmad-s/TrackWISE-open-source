export const PERFORMANCE_THRESHOLDS = {
  IMAGE_MAX_SIZE: 5 * 1024 * 1024, // 5MB
  DEBOUNCE_MS: 300,
  STALE_TIME: 5 * 60 * 1000, // 5 minutes
} as const;

export const API_BASE_URL =
  import.meta.env.VITE_API_URL?.replace('/api', '') ||
  'https://your-api.your-subdomain.workers.dev';

// ✅ Fallback mapping used when the backend does not send a label/color
export const DEFAULT_ROLE_LABELS: Record<string, string> = {
  superadmin: 'Super Admin',
  admin: 'Admin',
  qa: 'QA',
  be: 'Backend Developer',
  fe: 'Frontend Developer',
  mobile: 'Mobile Developer',
  pm: 'Product Manager',
} as const;

export const DEFAULT_ROLE_COLORS: Record<string, string> = {
  superadmin: 'bg-purple-500',
  admin: 'bg-red-500',
  qa: 'bg-blue-500',
  be: 'bg-green-500',
  fe: 'bg-yellow-500',
  mobile: 'bg-orange-500',
  pm: 'bg-pink-500',
} as const;

// ✅ Helper functions to resolve a label/color dynamically
export function getRoleLabel(role: string, customLabel?: string): string {
  if (customLabel) return customLabel;
  return DEFAULT_ROLE_LABELS[role] || role.toUpperCase();
}

export function getRoleColor(role: string, customColor?: string): string {
  if (customColor) return customColor;
  return DEFAULT_ROLE_COLORS[role] || 'bg-gray-500';
}

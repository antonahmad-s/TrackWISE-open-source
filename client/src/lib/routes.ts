/**
 * Centralized route constants for the application
 * Prevents hardcoded routes scattered throughout the codebase
 */

export const ROUTES = {
  // Public routes
  HOME: '/',
  LOGIN: '/login',
  REGISTER: '/register',
  FORGOT_PASSWORD: '/forgot-password',
  RESET_PASSWORD: '/reset-password',

  // Dashboard
  DASHBOARD: '/dashboard',

  // Bug routes
  BUGS: '/bugs',
  BUG_DETAIL: (id: number | string) => `/bugs/${id}`,
  BUG_CREATE: '/bugs/new',
  BUG_EDIT: (id: number | string) => `/bugs/${id}/edit`,

  // User routes
  PROFILE: '/profile',
  SETTINGS: '/settings',

  // Admin routes
  ADMIN: {
    ROOT: '/admin',
    USERS: '/admin/users',
    USER_DETAIL: (id: number | string) => `/admin/users/${id}`,
    ROLES: '/admin/roles',
    PERMISSIONS: '/admin/permissions',
    CUSTOM_FIELDS: '/admin/custom-fields',
    AUDIT_LOGS: '/admin/audit-logs',
    SETTINGS: '/admin/settings',

    // Security routes
    SECURITY: {
      DASHBOARD: '/admin/security',
      INCIDENTS: '/admin/security/incidents',
      INCIDENT_DETAIL: (id: number | string) =>
        `/admin/security/incidents/${id}`,
      AUTH_LOGS: '/admin/security/auth-logs',
      SETTINGS: '/admin/security/settings',
      CONFIG: '/admin/security/config',
      BLOCKED_IPS: '/admin/security/blocked-ips',
      ALERTS: '/admin/security/alerts',
    },
  },

  // Reports
  REPORTS: {
    ROOT: '/reports',
    BUG_SUMMARY: '/reports/bug-summary',
    USER_ACTIVITY: '/reports/user-activity',
    CUSTOM: '/reports/custom',
  },

  // Notifications
  NOTIFICATIONS: '/notifications',
  NOTIFICATION_SETTINGS: '/notifications/settings',
} as const;

// Type for route values
export type AppRoute = typeof ROUTES;

export default ROUTES;

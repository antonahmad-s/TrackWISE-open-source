/**
 * Permission Helper Functions
 * Determine what actions a user can perform based on their role
 */

export type UserRole =
  | 'superadmin'
  | 'admin'
  | 'qa'
  | 'be'
  | 'fe'
  | 'mobile'
  | 'pm';

export interface User {
  id: string;
  role: UserRole;
  permissions?: string[]; // ✅ NEW: Permissions from database
  [key: string]: any;
}

export interface Resource {
  reporterId?: string;
  assigneeId?: string;
  [key: string]: any;
}

interface FeaturePermissions {
  manageSettings: boolean;
  viewReports: boolean;
  exportData: boolean;
  createBugs: boolean;
}

const ROLE_FEATURE_PERMISSIONS: Record<UserRole, FeaturePermissions> = {
  superadmin: {
    manageSettings: true,
    viewReports: true,
    exportData: true,
    createBugs: true,
  },
  admin: {
    manageSettings: true,
    viewReports: true,
    exportData: true,
    createBugs: true,
  },
  qa: {
    manageSettings: false,
    viewReports: true,
    exportData: true,
    createBugs: true,
  },
  be: {
    manageSettings: false,
    viewReports: true,
    exportData: false,
    createBugs: true,
  },
  fe: {
    manageSettings: false,
    viewReports: true,
    exportData: false,
    createBugs: true,
  },
  mobile: {
    manageSettings: false,
    viewReports: true,
    exportData: false,
    createBugs: true,
  },
  pm: {
    manageSettings: false,
    viewReports: true,
    exportData: true,
    createBugs: false,
  },
};

function getFeaturePermissions(user: User | null): FeaturePermissions {
  if (!user) {
    return {
      manageSettings: false,
      viewReports: false,
      exportData: false,
      createBugs: false,
    };
  }

  return (
    ROLE_FEATURE_PERMISSIONS[user.role] ?? {
      manageSettings: false,
      viewReports: false,
      exportData: false,
      createBugs: false,
    }
  );
}

/**
 * Check if user has permission to perform an action
 */
export function hasPermission(
  user: User | null,
  action: 'create' | 'edit' | 'delete' | 'view' | 'assign',
  resource?: Resource
): boolean {
  if (!user) return false;

  const { role, id } = user;

  // Superadmin has all permissions
  if (role === 'superadmin') return true;

  // Admin has all permissions except creating superadmins
  if (role === 'admin') return true;

  // PM (Product Manager) is read-only
  if (role === 'pm') {
    return action === 'view';
  }

  // For other roles (qa, be, fe, mobile)
  switch (action) {
    case 'view':
      return true; // Everyone can view

    case 'create':
      return ['qa', 'be', 'fe', 'mobile'].includes(role);

    case 'edit':
      // Can edit if they own the resource
      if (resource) {
        return resource.reporterId === id || resource.assigneeId === id;
      }
      return false;

    case 'delete':
      // Only owner can delete (or admin/superadmin)
      if (resource) {
        return resource.reporterId === id;
      }
      return false;

    case 'assign':
      // Can assign bugs to others if they're the reporter or assignee
      if (resource) {
        return resource.reporterId === id || resource.assigneeId === id;
      }
      return false;

    default:
      return false;
  }
}

/**
 * Check if user can access admin panel
 */
export function canAccessAdmin(user: User | null): boolean {
  if (!user) return false;
  return ['superadmin', 'admin'].includes(user.role);
}

/**
 * Check if user can access security dashboard and settings
 * Only superadmin and admin roles can access security features
 */
export function canViewSecurity(user: User | null): boolean {
  if (!user) return false;
  return ['superadmin', 'admin'].includes(user.role);
}

/**
 * Check if user can manage other users
 */
export function canManageUsers(user: User | null): boolean {
  if (!user) return false;
  return user.role === 'superadmin';
}

/**
 * Check if user can manage roles
 */
export function canManageRoles(user: User | null): boolean {
  if (!user) return false;
  return user.role === 'superadmin' || user.role === 'admin';
}

/**
 * Check if user can manage global settings
 * NOW checks actual permissions from database!
 */
export function canManageSettings(user: User | null): boolean {
  if (!user) return false;

  // Check actual permissions array from backend (NEW!)
  if (user.permissions && Array.isArray(user.permissions)) {
    return (
      user.permissions.includes('email.manage_provider') ||
      user.permissions.includes('email.manage_templates') ||
      user.permissions.includes('telegram.manage_all_settings') ||
      user.permissions.includes('users.*') ||
      user.permissions.includes('roles.*') ||
      user.permissions.includes('*')
    );
  }

  // Fallback to role-based for backward compatibility
  return getFeaturePermissions(user).manageSettings;
}

/**
 * Helper to check if user has a specific permission string
 * Handles wildcard '*' for full access
 */
function checkPermissionString(user: User | null, permission: string): boolean {
  if (!user) return false;

  if (user.permissions && Array.isArray(user.permissions)) {
    // Wildcard '*' means full access
    if (user.permissions.includes('*')) return true;
    return user.permissions.includes(permission);
  }

  return false;
}

/**
 * Check if user can view analytics reports
 * NOW checks actual permissions from database!
 */
export function canViewReports(user: User | null): boolean {
  if (!user) return false;

  // Check actual permissions array from backend (handles wildcard '*')
  if (user.permissions && Array.isArray(user.permissions)) {
    return checkPermissionString(user, 'reports.view');
  }

  // Fallback to role-based
  return getFeaturePermissions(user).viewReports;
}

/**
 * Check if user can export data (CSV, etc.)
 */
export function canExportData(user: User | null): boolean {
  return getFeaturePermissions(user).exportData;
}

/**
 * Check if user can create bug reports
 */
export function canCreateBugs(user: User | null): boolean {
  return getFeaturePermissions(user).createBugs;
}

/**
 * Get permission label for UI display
 */
export function getPermissionLabel(action: string): string {
  const labels: Record<string, string> = {
    create: 'Create Bugs',
    edit: 'Edit Bugs',
    delete: 'Delete Bugs',
    view: 'View Bugs',
    assign: 'Assign Bugs',
    manage_users: 'Manage Users',
    manage_roles: 'Manage Roles',
  };
  return labels[action] || action;
}

/**
 * Get role display name
 */
export function getRoleLabel(role: UserRole): string {
  const labels: Record<UserRole, string> = {
    superadmin: 'Super Admin',
    admin: 'Admin',
    qa: 'QA',
    be: 'Backend Developer',
    fe: 'Frontend Developer',
    mobile: 'Mobile Developer',
    pm: 'Product Manager',
  };
  return labels[role] || role;
}

/**
 * Check if user can manage email provider settings (SMTP, API keys, etc.)
 */
export function canManageEmailProvider(user: User | null): boolean {
  if (!user) return false;

  // Check actual permissions
  if (user.permissions && Array.isArray(user.permissions)) {
    return (
      user.permissions.includes('email.manage_provider') ||
      user.permissions.includes('*')
    );
  }

  // Fallback to role-based (only admin/superadmin)
  return user.role === 'superadmin' || user.role === 'admin';
}

/**
 * Check if user can manage email templates (global templates)
 */
export function canManageEmailTemplates(user: User | null): boolean {
  if (!user) return false;

  // Check actual permissions
  if (user.permissions && Array.isArray(user.permissions)) {
    return (
      user.permissions.includes('email.manage_templates') ||
      user.permissions.includes('*')
    );
  }

  // Fallback to role-based (only admin/superadmin)
  return user.role === 'superadmin' || user.role === 'admin';
}

/**
 * Check if user can manage Telegram provider settings (bot token, webhook, etc.)
 */
export function canManageTelegramProvider(user: User | null): boolean {
  if (!user) return false;

  // Check actual permissions
  if (user.permissions && Array.isArray(user.permissions)) {
    return (
      user.permissions.includes('telegram.manage_all_settings') ||
      user.permissions.includes('*')
    );
  }

  // Fallback to role-based (only admin/superadmin)
  return user.role === 'superadmin' || user.role === 'admin';
}

/**
 * Check if user can view notification logs (email/telegram logs)
 */
export function canViewNotificationLogs(user: User | null): boolean {
  if (!user) return false;

  // Check actual permissions
  if (user.permissions && Array.isArray(user.permissions)) {
    return (
      user.permissions.includes('notifications.view_logs') ||
      user.permissions.includes('email.manage_provider') ||
      user.permissions.includes('telegram.manage_all_settings') ||
      user.permissions.includes('*')
    );
  }

  // Fallback to role-based (only admin/superadmin)
  return user.role === 'superadmin' || user.role === 'admin';
}

/**
 * Get role permissions summary
 */
export function getRolePermissions(role: UserRole): {
  create: boolean;
  edit: string;
  delete: string;
  view: boolean;
  manageUsers: boolean;
} {
  switch (role) {
    case 'superadmin':
      return {
        create: true,
        edit: 'All',
        delete: 'All',
        view: true,
        manageUsers: true,
      };
    case 'admin':
      return {
        create: true,
        edit: 'All',
        delete: 'All',
        view: true,
        manageUsers: false,
      };
    case 'pm':
      return {
        create: false,
        edit: 'None',
        delete: 'None',
        view: true,
        manageUsers: false,
      };
    default: // qa, be, fe, mobile
      return {
        create: true,
        edit: 'Own Only',
        delete: 'Own Only',
        view: true,
        manageUsers: false,
      };
  }
}

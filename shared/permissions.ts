/**
 * Permission System - Parameterized and Flexible
 * All permissions and roles are configurable through database
 */

// ============================================
// PERMISSION DEFINITIONS
// ============================================

export interface Permission {
  id: string;
  name: string;
  description: string;
  category: PermissionCategory;
}

export type PermissionCategory =
  | 'bugs'
  | 'users'
  | 'roles'
  | 'settings'
  | 'reports'
  | 'notifications'
  | 'projects'
  | 'comments';

// Comprehensive list of all available permissions
export const ALL_PERMISSIONS: Permission[] = [
  // Bug Permissions
  {
    id: 'bugs.view',
    name: 'View Bugs',
    description: 'Can view bug reports',
    category: 'bugs',
  },
  {
    id: 'bugs.view_all',
    name: 'View All Bugs',
    description: 'Can view all bugs (not just assigned/reported)',
    category: 'bugs',
  },
  {
    id: 'bugs.create',
    name: 'Create Bugs',
    description: 'Can create new bug reports',
    category: 'bugs',
  },
  {
    id: 'bugs.edit_own',
    name: 'Edit Own Bugs',
    description: 'Can edit bugs they created or are assigned to',
    category: 'bugs',
  },
  {
    id: 'bugs.edit_all',
    name: 'Edit All Bugs',
    description: 'Can edit any bug report',
    category: 'bugs',
  },
  {
    id: 'bugs.delete_own',
    name: 'Delete Own Bugs',
    description: 'Can delete bugs they created',
    category: 'bugs',
  },
  {
    id: 'bugs.delete_all',
    name: 'Delete All Bugs',
    description: 'Can delete any bug report',
    category: 'bugs',
  },
  {
    id: 'bugs.assign',
    name: 'Assign Bugs',
    description: 'Can assign bugs to users',
    category: 'bugs',
  },
  {
    id: 'bugs.change_status',
    name: 'Change Bug Status',
    description: 'Can change bug status',
    category: 'bugs',
  },
  {
    id: 'bugs.change_priority',
    name: 'Change Bug Priority',
    description: 'Can change bug priority',
    category: 'bugs',
  },

  // User Management Permissions
  {
    id: 'users.view',
    name: 'View Users',
    description: 'Can view user list',
    category: 'users',
  },
  {
    id: 'users.create',
    name: 'Create Users',
    description: 'Can create new users',
    category: 'users',
  },
  {
    id: 'users.edit',
    name: 'Edit Users',
    description: 'Can edit user information',
    category: 'users',
  },
  {
    id: 'users.delete',
    name: 'Delete Users',
    description: 'Can delete users',
    category: 'users',
  },
  {
    id: 'users.change_role',
    name: 'Change User Roles',
    description: 'Can change user roles',
    category: 'users',
  },

  // Role Management Permissions
  {
    id: 'roles.view',
    name: 'View Roles',
    description: 'Can view roles and permissions',
    category: 'roles',
  },
  {
    id: 'roles.create',
    name: 'Create Roles',
    description: 'Can create new roles',
    category: 'roles',
  },
  {
    id: 'roles.edit',
    name: 'Edit Roles',
    description: 'Can edit role permissions',
    category: 'roles',
  },
  {
    id: 'roles.delete',
    name: 'Delete Roles',
    description: 'Can delete custom roles',
    category: 'roles',
  },

  // Settings Permissions
  {
    id: 'settings.view',
    name: 'View Settings',
    description: 'Can view system settings',
    category: 'settings',
  },
  {
    id: 'settings.edit',
    name: 'Edit Settings',
    description: 'Can modify system settings',
    category: 'settings',
  },
  {
    id: 'settings.parameters',
    name: 'Manage Parameters',
    description: 'Can manage bug parameters and fields',
    category: 'settings',
  },

  // Reports & Analytics Permissions
  {
    id: 'reports.view',
    name: 'View Reports',
    description: 'Can view analytics and reports',
    category: 'reports',
  },
  {
    id: 'reports.export',
    name: 'Export Reports',
    description: 'Can export data to CSV/Excel',
    category: 'reports',
  },
  {
    id: 'reports.create',
    name: 'Create Custom Reports',
    description: 'Can create custom report templates',
    category: 'reports',
  },

  // Notification Permissions
  {
    id: 'notifications.view',
    name: 'View Notifications',
    description: 'Can view notifications',
    category: 'notifications',
  },
  {
    id: 'notifications.manage',
    name: 'Manage Notifications',
    description: 'Can manage notification settings',
    category: 'notifications',
  },

  // Project Permissions
  {
    id: 'projects.view',
    name: 'View Projects',
    description: 'Can view project list',
    category: 'projects',
  },
  {
    id: 'projects.create',
    name: 'Create Projects',
    description: 'Can create new projects',
    category: 'projects',
  },
  {
    id: 'projects.edit',
    name: 'Edit Projects',
    description: 'Can edit project information',
    category: 'projects',
  },
  {
    id: 'projects.delete',
    name: 'Delete Projects',
    description: 'Can delete projects',
    category: 'projects',
  },

  // Comment Permissions
  {
    id: 'comments.view',
    name: 'View Comments',
    description: 'Can view bug comments',
    category: 'comments',
  },
  {
    id: 'comments.create',
    name: 'Create Comments',
    description: 'Can add comments to bugs',
    category: 'comments',
  },
  {
    id: 'comments.edit_own',
    name: 'Edit Own Comments',
    description: 'Can edit their own comments',
    category: 'comments',
  },
  {
    id: 'comments.edit_all',
    name: 'Edit All Comments',
    description: 'Can edit any comment',
    category: 'comments',
  },
  {
    id: 'comments.delete_own',
    name: 'Delete Own Comments',
    description: 'Can delete their own comments',
    category: 'comments',
  },
  {
    id: 'comments.delete_all',
    name: 'Delete All Comments',
    description: 'Can delete any comment',
    category: 'comments',
  },
];

// ============================================
// ROLE DEFINITIONS
// ============================================

export interface RoleDefinition {
  id: string;
  name: string;
  displayName: string;
  description: string;
  permissions: string[]; // Array of permission IDs
  isSystem: boolean; // System roles cannot be deleted
  color?: string; // Optional color for UI display
}

// Default system roles with their permissions
export const DEFAULT_ROLES: RoleDefinition[] = [
  {
    id: 'superadmin',
    name: 'superadmin',
    displayName: 'Super Admin',
    description: 'Full system access with all permissions',
    permissions: ALL_PERMISSIONS.map((p) => p.id), // All permissions
    isSystem: true,
    color: '#dc2626', // red
  },
  {
    id: 'admin',
    name: 'admin',
    displayName: 'Administrator',
    description: 'Administrative access without user management',
    permissions: [
      // Bugs - All
      'bugs.view',
      'bugs.view_all',
      'bugs.create',
      'bugs.edit_all',
      'bugs.delete_all',
      'bugs.assign',
      'bugs.change_status',
      'bugs.change_priority',
      // Users - View only
      'users.view',
      // Roles - View only
      'roles.view',
      // Settings - Full
      'settings.view',
      'settings.edit',
      'settings.parameters',
      // Reports - Full
      'reports.view',
      'reports.export',
      'reports.create',
      // Notifications
      'notifications.view',
      'notifications.manage',
      // Projects - Full
      'projects.view',
      'projects.create',
      'projects.edit',
      'projects.delete',
      // Comments - Full
      'comments.view',
      'comments.create',
      'comments.edit_all',
      'comments.delete_all',
    ],
    isSystem: true,
    color: '#ea580c', // orange
  },
  {
    id: 'qa',
    name: 'qa',
    displayName: 'QA Tester',
    description: 'Quality Assurance team member',
    permissions: [
      // Bugs - Can manage own
      'bugs.view',
      'bugs.view_all',
      'bugs.create',
      'bugs.edit_own',
      'bugs.delete_own',
      'bugs.change_status',
      'bugs.change_priority',
      // Users - View only
      'users.view',
      // Settings - View only
      'settings.view',
      // Reports - View and export
      'reports.view',
      'reports.export',
      // Notifications
      'notifications.view',
      // Projects - View only
      'projects.view',
      // Comments - Full
      'comments.view',
      'comments.create',
      'comments.edit_own',
      'comments.delete_own',
    ],
    isSystem: true,
    color: '#16a34a', // green
  },
  {
    id: 'be',
    name: 'be',
    displayName: 'Backend Developer',
    description: 'Backend development team member',
    permissions: [
      // Bugs - Can manage own
      'bugs.view',
      'bugs.view_all',
      'bugs.create',
      'bugs.edit_own',
      'bugs.delete_own',
      'bugs.change_status',
      // Users - View only
      'users.view',
      // Settings - View only
      'settings.view',
      // Reports - View only
      'reports.view',
      // Notifications
      'notifications.view',
      // Projects - View only
      'projects.view',
      // Comments
      'comments.view',
      'comments.create',
      'comments.edit_own',
      'comments.delete_own',
    ],
    isSystem: true,
    color: '#2563eb', // blue
  },
  {
    id: 'fe',
    name: 'fe',
    displayName: 'Frontend Developer',
    description: 'Frontend development team member',
    permissions: [
      // Bugs - Can manage own
      'bugs.view',
      'bugs.view_all',
      'bugs.create',
      'bugs.edit_own',
      'bugs.delete_own',
      'bugs.change_status',
      // Users - View only
      'users.view',
      // Settings - View only
      'settings.view',
      // Reports - View only
      'reports.view',
      // Notifications
      'notifications.view',
      // Projects - View only
      'projects.view',
      // Comments
      'comments.view',
      'comments.create',
      'comments.edit_own',
      'comments.delete_own',
    ],
    isSystem: true,
    color: '#7c3aed', // purple
  },
  {
    id: 'mobile',
    name: 'mobile',
    displayName: 'Mobile Developer',
    description: 'Mobile development team member',
    permissions: [
      // Bugs - Can manage own
      'bugs.view',
      'bugs.view_all',
      'bugs.create',
      'bugs.edit_own',
      'bugs.delete_own',
      'bugs.change_status',
      // Users - View only
      'users.view',
      // Settings - View only
      'settings.view',
      // Reports - View only
      'reports.view',
      // Notifications
      'notifications.view',
      // Projects - View only
      'projects.view',
      // Comments
      'comments.view',
      'comments.create',
      'comments.edit_own',
      'comments.delete_own',
    ],
    isSystem: true,
    color: '#0891b2', // cyan
  },
  {
    id: 'pm',
    name: 'pm',
    displayName: 'Product Manager',
    description: 'Product management - read-only access',
    permissions: [
      // Bugs - View only
      'bugs.view',
      'bugs.view_all',
      // Users - View only
      'users.view',
      // Roles - View only
      'roles.view',
      // Settings - View only
      'settings.view',
      // Reports - Full access
      'reports.view',
      'reports.export',
      'reports.create',
      // Notifications
      'notifications.view',
      // Projects - View only
      'projects.view',
      // Comments - View and create
      'comments.view',
      'comments.create',
    ],
    isSystem: true,
    color: '#db2777', // pink
  },
];

// ============================================
// PERMISSION HELPER FUNCTIONS
// ============================================

export function getPermissionsByCategory(
  category: PermissionCategory
): Permission[] {
  return ALL_PERMISSIONS.filter((p) => p.category === category);
}

export function getPermissionById(id: string): Permission | undefined {
  return ALL_PERMISSIONS.find((p) => p.id === id);
}

export function getRoleById(id: string): RoleDefinition | undefined {
  return DEFAULT_ROLES.find((r) => r.id === id);
}

export function hasPermission(
  userPermissions: string[],
  requiredPermission: string
): boolean {
  return userPermissions.includes(requiredPermission);
}

export function hasAnyPermission(
  userPermissions: string[],
  requiredPermissions: string[]
): boolean {
  return requiredPermissions.some((p) => userPermissions.includes(p));
}

export function hasAllPermissions(
  userPermissions: string[],
  requiredPermissions: string[]
): boolean {
  return requiredPermissions.every((p) => userPermissions.includes(p));
}

// ============================================
// PERMISSION CATEGORIES
// ============================================

export const PERMISSION_CATEGORIES: {
  id: PermissionCategory;
  label: string;
  description: string;
}[] = [
  {
    id: 'bugs',
    label: 'Bug Management',
    description: 'Permissions related to creating, editing, and managing bugs',
  },
  {
    id: 'users',
    label: 'User Management',
    description: 'Permissions for managing users and their accounts',
  },
  {
    id: 'roles',
    label: 'Role Management',
    description: 'Permissions for managing roles and permissions',
  },
  {
    id: 'settings',
    label: 'System Settings',
    description: 'Permissions for viewing and editing system settings',
  },
  {
    id: 'reports',
    label: 'Reports & Analytics',
    description: 'Permissions for viewing and exporting reports',
  },
  {
    id: 'notifications',
    label: 'Notifications',
    description: 'Permissions for managing notifications',
  },
  {
    id: 'projects',
    label: 'Project Management',
    description: 'Permissions for managing projects',
  },
  {
    id: 'comments',
    label: 'Comments',
    description: 'Permissions for creating and managing comments',
  },
];

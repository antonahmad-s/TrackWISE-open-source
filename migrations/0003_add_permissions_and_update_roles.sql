-- Migration: Add permissions table and update roles table
-- Created: 2025-01-10

-- ============================================
-- Create permissions table
-- ============================================
CREATE TABLE IF NOT EXISTS permissions (
    id SERIAL PRIMARY KEY,
    permission_id VARCHAR(100) UNIQUE NOT NULL,
    name VARCHAR(200) NOT NULL,
    description TEXT,
    category VARCHAR(50) NOT NULL,
    is_system INTEGER DEFAULT 1, -- 1 = system permission (cannot delete), 0 = custom
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Create index for faster lookups
CREATE INDEX IF NOT EXISTS idx_permissions_category ON permissions(category);
CREATE INDEX IF NOT EXISTS idx_permissions_permission_id ON permissions(permission_id);

-- ============================================
-- Update roles table structure
-- ============================================
-- Add new columns to roles table
ALTER TABLE roles ADD COLUMN IF NOT EXISTS color VARCHAR(20);
ALTER TABLE roles ADD COLUMN IF NOT EXISTS icon VARCHAR(100);
ALTER TABLE roles ADD COLUMN IF NOT EXISTS sort_order INTEGER DEFAULT 0;

-- Update existing roles table comments
COMMENT ON COLUMN roles.permissions IS 'JSON array of permission IDs';
COMMENT ON COLUMN roles.color IS 'Optional hex color for UI display (e.g., #dc2626)';
COMMENT ON COLUMN roles.icon IS 'Optional icon identifier for future use (parameterized but not displayed)';
COMMENT ON COLUMN roles.sort_order IS 'Order for displaying roles in UI';

-- ============================================
-- Insert default permissions
-- ============================================

-- Bug Management Permissions
INSERT INTO permissions (permission_id, name, description, category, is_system) VALUES
('bugs.view', 'View Bugs', 'Can view bug reports', 'bugs', 1),
('bugs.view_all', 'View All Bugs', 'Can view all bugs (not just assigned/reported)', 'bugs', 1),
('bugs.create', 'Create Bugs', 'Can create new bug reports', 'bugs', 1),
('bugs.edit_own', 'Edit Own Bugs', 'Can edit bugs they created or are assigned to', 'bugs', 1),
('bugs.edit_all', 'Edit All Bugs', 'Can edit any bug report', 'bugs', 1),
('bugs.delete_own', 'Delete Own Bugs', 'Can delete bugs they created', 'bugs', 1),
('bugs.delete_all', 'Delete All Bugs', 'Can delete any bug report', 'bugs', 1),
('bugs.assign', 'Assign Bugs', 'Can assign bugs to users', 'bugs', 1),
('bugs.change_status', 'Change Bug Status', 'Can change bug status', 'bugs', 1),
('bugs.change_priority', 'Change Bug Priority', 'Can change bug priority', 'bugs', 1);

-- User Management Permissions
INSERT INTO permissions (permission_id, name, description, category, is_system) VALUES
('users.view', 'View Users', 'Can view user list', 'users', 1),
('users.create', 'Create Users', 'Can create new users', 'users', 1),
('users.edit', 'Edit Users', 'Can edit user information', 'users', 1),
('users.delete', 'Delete Users', 'Can delete users', 'users', 1),
('users.change_role', 'Change User Roles', 'Can change user roles', 'users', 1);

-- Role Management Permissions
INSERT INTO permissions (permission_id, name, description, category, is_system) VALUES
('roles.view', 'View Roles', 'Can view roles and permissions', 'roles', 1),
('roles.create', 'Create Roles', 'Can create new roles', 'roles', 1),
('roles.edit', 'Edit Roles', 'Can edit role permissions', 'roles', 1),
('roles.delete', 'Delete Roles', 'Can delete custom roles', 'roles', 1);

-- Settings Permissions
INSERT INTO permissions (permission_id, name, description, category, is_system) VALUES
('settings.view', 'View Settings', 'Can view system settings', 'settings', 1),
('settings.edit', 'Edit Settings', 'Can modify system settings', 'settings', 1),
('settings.parameters', 'Manage Parameters', 'Can manage bug parameters and fields', 'settings', 1);

-- Reports & Analytics Permissions
INSERT INTO permissions (permission_id, name, description, category, is_system) VALUES
('reports.view', 'View Reports', 'Can view analytics and reports', 'reports', 1),
('reports.export', 'Export Reports', 'Can export data to CSV/Excel', 'reports', 1),
('reports.create', 'Create Custom Reports', 'Can create custom report templates', 'reports', 1);

-- Notification Permissions
INSERT INTO permissions (permission_id, name, description, category, is_system) VALUES
('notifications.view', 'View Notifications', 'Can view notifications', 'notifications', 1),
('notifications.manage', 'Manage Notifications', 'Can manage notification settings', 'notifications', 1);

-- Project Permissions
INSERT INTO permissions (permission_id, name, description, category, is_system) VALUES
('projects.view', 'View Projects', 'Can view project list', 'projects', 1),
('projects.create', 'Create Projects', 'Can create new projects', 'projects', 1),
('projects.edit', 'Edit Projects', 'Can edit project information', 'projects', 1),
('projects.delete', 'Delete Projects', 'Can delete projects', 'projects', 1);

-- Comment Permissions
INSERT INTO permissions (permission_id, name, description, category, is_system) VALUES
('comments.view', 'View Comments', 'Can view bug comments', 'comments', 1),
('comments.create', 'Create Comments', 'Can add comments to bugs', 'comments', 1),
('comments.edit_own', 'Edit Own Comments', 'Can edit their own comments', 'comments', 1),
('comments.edit_all', 'Edit All Comments', 'Can edit any comment', 'comments', 1),
('comments.delete_own', 'Delete Own Comments', 'Can delete their own comments', 'comments', 1),
('comments.delete_all', 'Delete All Comments', 'Can delete any comment', 'comments', 1);

-- ============================================
-- Update existing roles with new structure
-- ============================================

-- Note: This assumes roles table already has data
-- Update superadmin role
UPDATE roles SET 
    color = '#dc2626',
    sort_order = 1,
    permissions = '[
        "bugs.view", "bugs.view_all", "bugs.create", "bugs.edit_own", "bugs.edit_all", 
        "bugs.delete_own", "bugs.delete_all", "bugs.assign", "bugs.change_status", "bugs.change_priority",
        "users.view", "users.create", "users.edit", "users.delete", "users.change_role",
        "roles.view", "roles.create", "roles.edit", "roles.delete",
        "settings.view", "settings.edit", "settings.parameters",
        "reports.view", "reports.export", "reports.create",
        "notifications.view", "notifications.manage",
        "projects.view", "projects.create", "projects.edit", "projects.delete",
        "comments.view", "comments.create", "comments.edit_own", "comments.edit_all", "comments.delete_own", "comments.delete_all"
    ]'
WHERE name = 'superadmin';

-- Update admin role
UPDATE roles SET 
    color = '#ea580c',
    sort_order = 2,
    permissions = '[
        "bugs.view", "bugs.view_all", "bugs.create", "bugs.edit_all", "bugs.delete_all", 
        "bugs.assign", "bugs.change_status", "bugs.change_priority",
        "users.view",
        "roles.view",
        "settings.view", "settings.edit", "settings.parameters",
        "reports.view", "reports.export", "reports.create",
        "notifications.view", "notifications.manage",
        "projects.view", "projects.create", "projects.edit", "projects.delete",
        "comments.view", "comments.create", "comments.edit_all", "comments.delete_all"
    ]'
WHERE name = 'admin';

-- Update QA role (including settings.view permission)
UPDATE roles SET 
    color = '#16a34a',
    sort_order = 3,
    permissions = '[
        "bugs.view", "bugs.view_all", "bugs.create", "bugs.edit_own", "bugs.delete_own", 
        "bugs.change_status", "bugs.change_priority",
        "users.view",
        "settings.view",
        "reports.view", "reports.export",
        "notifications.view",
        "projects.view",
        "comments.view", "comments.create", "comments.edit_own", "comments.delete_own"
    ]'
WHERE name = 'qa';

-- Update BE role
UPDATE roles SET 
    color = '#2563eb',
    sort_order = 4,
    permissions = '[
        "bugs.view", "bugs.view_all", "bugs.create", "bugs.edit_own", "bugs.delete_own", "bugs.change_status",
        "users.view",
        "settings.view",
        "reports.view",
        "notifications.view",
        "projects.view",
        "comments.view", "comments.create", "comments.edit_own", "comments.delete_own"
    ]'
WHERE name = 'be';

-- Update FE role
UPDATE roles SET 
    color = '#7c3aed',
    sort_order = 5,
    permissions = '[
        "bugs.view", "bugs.view_all", "bugs.create", "bugs.edit_own", "bugs.delete_own", "bugs.change_status",
        "users.view",
        "settings.view",
        "reports.view",
        "notifications.view",
        "projects.view",
        "comments.view", "comments.create", "comments.edit_own", "comments.delete_own"
    ]'
WHERE name = 'fe';

-- Update Mobile role
UPDATE roles SET 
    color = '#0891b2',
    sort_order = 6,
    permissions = '[
        "bugs.view", "bugs.view_all", "bugs.create", "bugs.edit_own", "bugs.delete_own", "bugs.change_status",
        "users.view",
        "settings.view",
        "reports.view",
        "notifications.view",
        "projects.view",
        "comments.view", "comments.create", "comments.edit_own", "comments.delete_own"
    ]'
WHERE name = 'mobile';

-- Update PM role
UPDATE roles SET 
    color = '#db2777',
    sort_order = 7,
    permissions = '[
        "bugs.view", "bugs.view_all",
        "users.view",
        "roles.view",
        "settings.view",
        "reports.view", "reports.export", "reports.create",
        "notifications.view",
        "projects.view",
        "comments.view", "comments.create"
    ]'
WHERE name = 'pm';

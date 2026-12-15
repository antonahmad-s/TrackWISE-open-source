-- Migration: Add Telegram and Email notification permissions
-- Created: 2025-11-07
-- Purpose: Add granular permissions for Telegram and Email notification settings

-- ============================================
-- Add Telegram Permissions
-- ============================================
INSERT INTO permissions (permission_id, name, description, category, is_system) VALUES
('telegram.view_settings', 'View Telegram Settings', 'Can view own Telegram notification settings', 'telegram', 1),
('telegram.edit_my_settings', 'Edit My Telegram Settings', 'Can edit own Telegram connection and preferences', 'telegram', 1),
('telegram.edit_notification_preferences', 'Edit Telegram Notification Preferences', 'Can customize which Telegram notifications to receive', 'telegram', 1),
('telegram.manage_all_settings', 'Manage All Telegram Settings', 'Can manage Telegram settings for all users (admin)', 'telegram', 1)
ON CONFLICT (permission_id) DO NOTHING;

-- ============================================
-- Add Email Permissions
-- ============================================
INSERT INTO permissions (permission_id, name, description, category, is_system) VALUES
('email.view_settings', 'View Email Settings', 'Can view own Email notification settings', 'email', 1),
('email.edit_my_settings', 'Edit My Email Settings', 'Can edit own Email notification preferences', 'email', 1),
('email.edit_notification_preferences', 'Edit Email Notification Preferences', 'Can customize which Email notifications to receive', 'email', 1),
('email.manage_provider', 'Manage Email Provider', 'Can configure Email provider settings (admin)', 'email', 1),
('email.manage_templates', 'Manage Email Templates', 'Can edit Email notification templates (admin)', 'email', 1)
ON CONFLICT (permission_id) DO NOTHING;

-- ============================================
-- Update existing roles with new permissions
-- ============================================

-- Superadmin: Full access to all Telegram and Email permissions
UPDATE roles SET 
    permissions = permissions::jsonb || 
    '["telegram.view_settings", "telegram.edit_my_settings", "telegram.edit_notification_preferences", "telegram.manage_all_settings", 
      "email.view_settings", "email.edit_my_settings", "email.edit_notification_preferences", "email.manage_provider", "email.manage_templates"]'::jsonb
WHERE name = 'superadmin';

-- Admin: Can manage provider/templates but not edit other users' personal settings
UPDATE roles SET 
    permissions = permissions::jsonb || 
    '["telegram.view_settings", "telegram.edit_my_settings", "telegram.edit_notification_preferences",
      "email.view_settings", "email.edit_my_settings", "email.edit_notification_preferences", "email.manage_provider", "email.manage_templates"]'::jsonb
WHERE name = 'admin';

-- All other roles: Can only edit their own settings
UPDATE roles SET 
    permissions = permissions::jsonb || 
    '["telegram.view_settings", "telegram.edit_my_settings", "telegram.edit_notification_preferences",
      "email.view_settings", "email.edit_my_settings", "email.edit_notification_preferences"]'::jsonb
WHERE name IN ('qa', 'be', 'fe', 'mobile', 'pm', 'developer', 'tester')
  AND NOT (permissions::jsonb ? 'telegram.view_settings');

-- ============================================
-- Add comments for documentation
-- ============================================
COMMENT ON TABLE permissions IS 'System permissions for role-based access control. Telegram and Email permissions added for granular notification control.';

-- ============================================
-- Verification query (optional, for manual checking)
-- ============================================
-- SELECT permission_id, name, category FROM permissions WHERE category IN ('telegram', 'email') ORDER BY category, permission_id;

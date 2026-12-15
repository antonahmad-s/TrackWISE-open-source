-- ============================================
-- ROLE MANAGEMENT FIXES
-- Fix display_name NULL issues and update permissions
-- ============================================

-- ============================================
-- FIX 1: Update display_name for system roles
-- ============================================
UPDATE roles 
SET display_name = 'Super Administrator'
WHERE name = 'superadmin' AND (display_name IS NULL OR display_name = '');

UPDATE roles 
SET display_name = 'Administrator'
WHERE name = 'admin' AND (display_name IS NULL OR display_name = '');

UPDATE roles 
SET display_name = 'Quality Assurance'
WHERE name = 'qa' AND (display_name IS NULL OR display_name = '');

UPDATE roles 
SET display_name = 'Backend Developer'
WHERE name = 'be' AND (display_name IS NULL OR display_name = '');

UPDATE roles 
SET display_name = 'Frontend Developer'
WHERE name = 'fe' AND (display_name IS NULL OR display_name = '');

-- ============================================
-- FIX 2: Update superadmin to have ALL permissions
-- ============================================
WITH all_perms AS (
  SELECT json_agg(permission_id ORDER BY permission_id) as all_permission_ids
  FROM permissions
)
UPDATE roles 
SET permissions = (SELECT all_permission_ids::text FROM all_perms)
WHERE name = 'superadmin';

-- ============================================
-- VERIFICATION
-- ============================================

-- Check display names are no longer NULL
SELECT 
  id, 
  name, 
  display_name,
  color
FROM roles 
ORDER BY name;

-- Check permission counts
SELECT 
  name,
  display_name,
  jsonb_array_length(permissions::jsonb) as permission_count
FROM roles 
ORDER BY name;

-- Check total permissions available
SELECT COUNT(*) as total_permissions_in_db FROM permissions;

-- Show superadmin permissions (should match total_permissions_in_db)
SELECT 
  name,
  display_name,
  jsonb_array_length(permissions::jsonb) as permission_count,
  jsonb_array_length(permissions::jsonb) = (SELECT COUNT(*) FROM permissions) as has_all_permissions
FROM roles 
WHERE name = 'superadmin';

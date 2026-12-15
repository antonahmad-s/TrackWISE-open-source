-- Update superadmin to have ALL permissions
-- This will give superadmin full access to everything

-- First, let's build the array of all permission_ids
WITH all_perms AS (
  SELECT json_agg(permission_id ORDER BY permission_id) as all_permission_ids
  FROM permissions
)
UPDATE roles 
SET permissions = (SELECT all_permission_ids::text FROM all_perms)
WHERE name = 'superadmin';

-- Verify superadmin now has all permissions
SELECT 
  name,
  display_name,
  jsonb_array_length(permissions::jsonb) as permission_count,
  permissions
FROM roles 
WHERE name = 'superadmin';

-- Show all permissions for reference
SELECT COUNT(*) as total_permissions_in_db FROM permissions;

-- Check permissions structure
SELECT id, permission_id, name, category 
FROM permissions 
ORDER BY category, name 
LIMIT 5;

-- Check how many permissions exist
SELECT COUNT(*) as total_permissions FROM permissions;

-- Check superadmin role
SELECT 
  id, 
  name, 
  display_name,
  description,
  permissions,
  color
FROM roles 
WHERE name = 'superadmin';

-- Check admin role  
SELECT 
  id, 
  name, 
  display_name,
  description,
  permissions,
  color
FROM roles 
WHERE name = 'admin';

-- Count permissions in superadmin role
SELECT 
  name,
  jsonb_array_length(permissions::jsonb) as permission_count
FROM roles 
WHERE name IN ('superadmin', 'admin');

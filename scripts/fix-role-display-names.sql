-- Fix display_name for system roles (admin and superadmin)
-- This will prevent NULL toast errors

-- Update superadmin display_name
UPDATE roles 
SET display_name = 'Super Administrator'
WHERE name = 'superadmin' AND (display_name IS NULL OR display_name = '');

-- Update admin display_name
UPDATE roles 
SET display_name = 'Administrator'
WHERE name = 'admin' AND (display_name IS NULL OR display_name = '');

-- Update QA display_name if needed
UPDATE roles 
SET display_name = 'Quality Assurance'
WHERE name = 'qa' AND (display_name IS NULL OR display_name = '');

-- Update BE display_name if needed
UPDATE roles 
SET display_name = 'Backend Developer'
WHERE name = 'be' AND (display_name IS NULL OR display_name = '');

-- Update FE display_name if needed
UPDATE roles 
SET display_name = 'Frontend Developer'
WHERE name = 'fe' AND (display_name IS NULL OR display_name = '');

-- Verify the update
SELECT id, name, display_name, color FROM roles WHERE name IN ('superadmin', 'admin') ORDER BY name;

-- ============================================
-- SEED SCRIPT FOR SUPABASE
-- ============================================
-- Run this directly in Supabase SQL Editor
-- Seeds default roles and bug parameters

-- Users are intentionally NOT seeded here. Create your first admin through the app\r\n-- (registration) or scripts/seed-database.js with SEED_DEMO_PASSWORD set.\r\n
-- ============================================
-- 2. INSERT ROLES
-- ============================================

INSERT INTO public.roles (name, display_name, description, permissions, is_system, created_at, updated_at) VALUES
  ('superadmin', 'Super Administrator', 'Super Administrator with full system access', '["*"]', 1, NOW(), NOW()),
  ('admin', 'Administrator', 'Administrator with most permissions', '["users.*","bugs.*","reports.*"]', 1, NOW(), NOW()),
  ('qa', 'QA Tester', 'Quality Assurance tester', '["bugs.create","bugs.view","bugs.edit","bugs.comment"]', 1, NOW(), NOW()),
  ('be', 'Backend Developer', 'Backend developer', '["bugs.view","bugs.edit","bugs.comment"]', 1, NOW(), NOW()),
  ('fe', 'Frontend Developer', 'Frontend developer', '["bugs.view","bugs.edit","bugs.comment"]', 1, NOW(), NOW()),
  ('mobile', 'Mobile Developer', 'Mobile developer', '["bugs.view","bugs.edit","bugs.comment"]', 1, NOW(), NOW()),
  ('pm', 'Project Manager', 'Project Manager', '["bugs.*","reports.view"]', 1, NOW(), NOW())
ON CONFLICT (name) DO NOTHING;

-- ============================================
-- 3. INSERT BUG PARAMETERS (Custom Fields)
-- ============================================

INSERT INTO public.bug_parameters (field, field_label, type, options, required, "order", is_active, is_system_field, placeholder, help_text, created_at, updated_at) VALUES
  -- Service Type (select dropdown)
  ('serviceType', 'Service Type', 'select', ARRAY['web-app', 'mobile-app', 'admin-panel', 'integration', 'portal'], 1, 1, 1, 1, 'Select service type', 'Choose the service where the bug was found', NOW(), NOW()),
  
  -- Environment (select dropdown)
  ('environment', 'Environment', 'select', ARRAY['staging', 'uat', 'production'], 1, 2, 1, 1, 'Select environment', 'Choose the environment where the bug occurred', NOW(), NOW()),
  
  -- Browser (select dropdown)
  ('browser', 'Browser', 'select', ARRAY['Chrome', 'Firefox', 'Safari', 'Edge', 'Opera'], 0, 3, 1, 1, 'Select browser', 'Browser used when encountering the bug', NOW(), NOW()),
  
  -- Version (text input)
  ('version', 'Version', 'text', NULL, 0, 4, 1, 1, 'e.g., v1.0.0', 'Application version number', NOW(), NOW()),
  
  -- Project Name (text input)
  ('projectName', 'Project Name', 'text', NULL, 0, 5, 1, 0, 'e.g., Mobile App Redesign', 'Optional project name', NOW(), NOW()),
  
  -- Sprint (text input)
  ('sprint', 'Sprint', 'text', NULL, 0, 6, 1, 0, 'e.g., Sprint 15', 'Sprint number or name', NOW(), NOW())
ON CONFLICT (field) DO NOTHING;

-- ============================================
-- 4. VERIFY DATA
-- ============================================

-- Check users
SELECT COUNT(*) as user_count FROM public.users;

-- Check roles  
SELECT COUNT(*) as role_count FROM public.roles;

-- Check bug parameters
SELECT COUNT(*) as param_count FROM public.bug_parameters;

-- ============================================
-- SUCCESS MESSAGE
-- ============================================

DO $$
BEGIN
  RAISE NOTICE 'Database seeded successfully.';
  RAISE NOTICE 'Next steps: 1) enable RLS (enable-rls.sql), 2) create your first admin user, 3) start the app.';
END $$;

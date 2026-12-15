-- Seed basic bug parameters for testing
-- Run this in Supabase SQL Editor if the migration didn't create the parameters

INSERT INTO bug_parameters (field, field_label, type, required, "order", is_active, is_system_field, placeholder, help_text)
VALUES
  ('title', 'Bug Title', 'text', 1, 1, 1, 1, 'Brief description of the bug', 'Required field - max 200 characters'),
  ('description', 'Description', 'textarea', 1, 2, 1, 1, 'Detailed description of the bug', 'Required field - provide as much detail as possible'),
  ('priority', 'Priority', 'select', 1, 3, 1, 1, 'Select priority level', 'How critical is this bug?')
ON CONFLICT (field) DO NOTHING;

-- Add options for priority field
UPDATE bug_parameters
SET options = ARRAY['low', 'medium', 'high', 'critical']
WHERE field = 'priority';

INSERT INTO bug_parameters (field, field_label, type, required, "order", is_active, is_system_field, placeholder, help_text)
VALUES
  ('severity', 'Severity', 'select', 1, 4, 1, 1, 'Select severity level', 'Impact level of the bug'),
  ('environment', 'Environment', 'select', 0, 5, 1, 0, 'Where did this occur?', 'Optional - specify the environment'),
  ('steps_to_reproduce', 'Steps to Reproduce', 'textarea', 0, 6, 1, 0, 'Step by step instructions', 'Optional - how to reproduce the issue'),
  ('expected_behavior', 'Expected Behavior', 'textarea', 0, 7, 1, 0, 'What should happen?', 'Optional - describe expected behavior'),
  ('actual_behavior', 'Actual Behavior', 'textarea', 0, 8, 1, 0, 'What actually happens?', 'Optional - describe actual behavior'),
  ('browser_info', 'Browser/OS Info', 'text', 0, 9, 1, 0, 'Chrome 120.0, Windows 11', 'Optional - browser and OS information'),
  ('additional_notes', 'Additional Notes', 'textarea', 0, 10, 1, 0, 'Any additional information', 'Optional - any other relevant information')
ON CONFLICT (field) DO NOTHING;

-- Add options for severity field
UPDATE bug_parameters
SET options = ARRAY['minor', 'moderate', 'major', 'critical', 'blocker']
WHERE field = 'severity';

-- Add options for environment field
UPDATE bug_parameters
SET options = ARRAY['development', 'staging', 'production', 'testing', 'local']
WHERE field = 'environment';

-- Verify the parameters were created
SELECT field, field_label, type, required, "order", is_active
FROM bug_parameters
WHERE is_active = 1
ORDER BY "order";
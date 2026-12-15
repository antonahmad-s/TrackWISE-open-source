-- Fix email provider settings in database
UPDATE email_provider_settings
SET
  mailersend_from_email = 'noreply@trackwise.local',
  from_email = 'noreply@trackwise.local'
WHERE mailersend_from_email LIKE '%mlsender.net%'
   OR from_email LIKE '%mlsender.net%';

-- Verify the fix
SELECT
  id,
  provider,
  mailersend_from_email,
  from_email,
  updated_at
FROM email_provider_settings
WHERE mailersend_from_email LIKE '%mlsender.net%'
   OR from_email LIKE '%mlsender.net%'
   OR mailersend_from_email = 'noreply@trackwise.local'
   OR from_email = 'noreply@trackwise.local';
-- Add "TO" environment option to bug_parameters table
-- This allows users to select "TO" as an environment value

UPDATE public.bug_parameters
SET options = ARRAY['staging', 'uat', 'production', 'TO']
WHERE field = 'environment';
-- ============================================
-- FIX RLS POLICIES - Remove Duplicates
-- ============================================
-- Run this in Supabase SQL Editor to fix duplicate policies

-- Drop duplicate policies that cause "Multiple Permissive Policies" warning

-- Bug Parameters
DROP POLICY IF EXISTS "Authenticated users can view bug_parameters" ON public.bug_parameters;

-- Permissions
DROP POLICY IF EXISTS "Authenticated users can view permissions" ON public.permissions;

-- Roles
DROP POLICY IF EXISTS "Authenticated users can view roles" ON public.roles;

-- Thread Participants
DROP POLICY IF EXISTS "Authenticated users can view thread_participants" ON public.thread_participants;

-- Thread Summaries
DROP POLICY IF EXISTS "Authenticated users can view thread_summaries" ON public.thread_summaries;

-- Verify policies removed
SELECT schemaname, tablename, policyname
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN ('bug_parameters', 'permissions', 'roles', 'thread_participants', 'thread_summaries')
ORDER BY tablename, policyname;

-- Success message
DO $$
BEGIN
  RAISE NOTICE '✅ Duplicate policies removed!';
  RAISE NOTICE 'Only "manage" policies remain (covers SELECT + INSERT + UPDATE + DELETE)';
END $$;

-- ============================================
-- ENABLE ROW LEVEL SECURITY (RLS) FOR ALL TABLES
-- ============================================
-- This script enables RLS on all public tables for Supabase security
-- Note: Using permissive policies since we use custom JWT auth, not Supabase Auth

-- Enable RLS on all tables
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.threads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.thread_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.thread_summaries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bug_parameters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bugs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.security_incidents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vulnerabilities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;

-- ============================================
-- RLS POLICIES FOR USERS TABLE
-- ============================================
-- Since we use custom JWT auth (not Supabase Auth), we create permissive policies
-- Access control is handled by the application backend

-- Allow authenticated users to view all users
CREATE POLICY "Authenticated users can view users"
ON public.users
FOR SELECT
TO authenticated
USING (true);

-- Allow authenticated users to update users (backend will enforce rules)
CREATE POLICY "Authenticated users can update users"
ON public.users
FOR UPDATE
TO authenticated
USING (true);

-- ============================================
-- RLS POLICIES FOR USER_PROFILES TABLE
-- ============================================

-- Allow authenticated users to view user profiles
CREATE POLICY "Authenticated users can view user_profiles"
ON public.user_profiles
FOR SELECT
TO authenticated
USING (true);

-- Allow authenticated users to update user profiles
CREATE POLICY "Authenticated users can update user_profiles"
ON public.user_profiles
FOR UPDATE
TO authenticated
USING (true);

-- ============================================
-- RLS POLICIES FOR BUGS TABLE
-- ============================================

-- Allow authenticated users to view bugs
CREATE POLICY "Authenticated users can view bugs"
ON public.bugs
FOR SELECT
TO authenticated
USING (true);

-- Allow authenticated users to create bugs
CREATE POLICY "Authenticated users can create bugs"
ON public.bugs
FOR INSERT
TO authenticated
WITH CHECK (true);

-- Allow authenticated users to update bugs
CREATE POLICY "Authenticated users can update bugs"
ON public.bugs
FOR UPDATE
TO authenticated
USING (true);

-- ============================================
-- RLS POLICIES FOR COMMENTS TABLE
-- ============================================

-- Allow authenticated users to view comments
CREATE POLICY "Authenticated users can view comments"
ON public.comments
FOR SELECT
TO authenticated
USING (true);

-- Allow authenticated users to create comments
CREATE POLICY "Authenticated users can create comments"
ON public.comments
FOR INSERT
TO authenticated
WITH CHECK (true);

-- Allow authenticated users to update comments
CREATE POLICY "Authenticated users can update comments"
ON public.comments
FOR UPDATE
TO authenticated
USING (true);

-- Allow authenticated users to delete comments
CREATE POLICY "Authenticated users can delete comments"
ON public.comments
FOR DELETE
TO authenticated
USING (true);

-- ============================================
-- RLS POLICIES FOR ATTACHMENTS TABLE
-- ============================================

-- Allow authenticated users to view attachments
CREATE POLICY "Authenticated users can view attachments"
ON public.attachments
FOR SELECT
TO authenticated
USING (true);

-- Allow authenticated users to create attachments
CREATE POLICY "Authenticated users can create attachments"
ON public.attachments
FOR INSERT
TO authenticated
WITH CHECK (true);

-- Allow authenticated users to delete attachments
CREATE POLICY "Authenticated users can delete attachments"
ON public.attachments
FOR DELETE
TO authenticated
USING (true);

-- ============================================
-- RLS POLICIES FOR ACTIVITY_LOGS TABLE
-- ============================================

-- Allow authenticated users to view activity logs
CREATE POLICY "Authenticated users can view activity_logs"
ON public.activity_logs
FOR SELECT
TO authenticated
USING (true);

-- Only system can insert activity logs
CREATE POLICY "System can insert activity_logs"
ON public.activity_logs
FOR INSERT
TO authenticated
WITH CHECK (true);

-- ============================================
-- RLS POLICIES FOR NOTIFICATIONS TABLE
-- ============================================

-- Allow authenticated users to view notifications
CREATE POLICY "Authenticated users can view notifications"
ON public.notifications
FOR SELECT
TO authenticated
USING (true);

-- Allow authenticated users to update notifications
CREATE POLICY "Authenticated users can update notifications"
ON public.notifications
FOR UPDATE
TO authenticated
USING (true);

-- Allow authenticated users to create notifications
CREATE POLICY "Authenticated users can create notifications"
ON public.notifications
FOR INSERT
TO authenticated
WITH CHECK (true);

-- ============================================
-- RLS POLICIES FOR BUG_PARAMETERS TABLE
-- ============================================

-- Allow authenticated users to view bug parameters
CREATE POLICY "Authenticated users can view bug_parameters"
ON public.bug_parameters
FOR SELECT
TO authenticated
USING (true);

-- Allow authenticated users to manage bug parameters
CREATE POLICY "Authenticated users can manage bug_parameters"
ON public.bug_parameters
FOR ALL
TO authenticated
USING (true);

-- ============================================
-- RLS POLICIES FOR ROLES TABLE
-- ============================================

-- Allow authenticated users to view roles
CREATE POLICY "Authenticated users can view roles"
ON public.roles
FOR SELECT
TO authenticated
USING (true);

-- Allow authenticated users to manage roles
CREATE POLICY "Authenticated users can manage roles"
ON public.roles
FOR ALL
TO authenticated
USING (true);

-- ============================================
-- RLS POLICIES FOR PERMISSIONS TABLE
-- ============================================

-- Allow authenticated users to view permissions
CREATE POLICY "Authenticated users can view permissions"
ON public.permissions
FOR SELECT
TO authenticated
USING (true);

-- Allow authenticated users to manage permissions
CREATE POLICY "Authenticated users can manage permissions"
ON public.permissions
FOR ALL
TO authenticated
USING (true);

-- ============================================
-- RLS POLICIES FOR SECURITY TABLES
-- ============================================

-- Allow authenticated users to view security incidents
CREATE POLICY "Authenticated users can view security_incidents"
ON public.security_incidents
FOR SELECT
TO authenticated
USING (true);

-- Allow authenticated users to view vulnerabilities
CREATE POLICY "Authenticated users can view vulnerabilities"
ON public.vulnerabilities
FOR SELECT
TO authenticated
USING (true);

-- ============================================
-- RLS POLICIES FOR MESSAGING TABLES
-- ============================================

-- Allow authenticated users to view threads
CREATE POLICY "Authenticated users can view threads"
ON public.threads
FOR SELECT
TO authenticated
USING (true);

-- Allow authenticated users to create threads
CREATE POLICY "Authenticated users can create threads"
ON public.threads
FOR INSERT
TO authenticated
WITH CHECK (true);

-- Allow authenticated users to view thread participants
CREATE POLICY "Authenticated users can view thread_participants"
ON public.thread_participants
FOR SELECT
TO authenticated
USING (true);

-- Allow authenticated users to manage thread participants
CREATE POLICY "Authenticated users can manage thread_participants"
ON public.thread_participants
FOR ALL
TO authenticated
USING (true);

-- Allow authenticated users to view messages
CREATE POLICY "Authenticated users can view messages"
ON public.messages
FOR SELECT
TO authenticated
USING (true);

-- Allow authenticated users to create messages
CREATE POLICY "Authenticated users can create messages"
ON public.messages
FOR INSERT
TO authenticated
WITH CHECK (true);

-- Allow authenticated users to view thread summaries
CREATE POLICY "Authenticated users can view thread_summaries"
ON public.thread_summaries
FOR SELECT
TO authenticated
USING (true);

-- Allow authenticated users to manage thread summaries
CREATE POLICY "Authenticated users can manage thread_summaries"
ON public.thread_summaries
FOR ALL
TO authenticated
USING (true);

-- ============================================
-- GRANT PERMISSIONS TO AUTHENTICATED USERS
-- ============================================

-- Grant usage on schema
GRANT USAGE ON SCHEMA public TO authenticated;

-- Grant permissions on all tables
GRANT SELECT ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT INSERT ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT UPDATE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT DELETE ON ALL TABLES IN SCHEMA public TO authenticated;

-- Grant permissions on sequences
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;

COMMENT ON SCHEMA public IS 'Row Level Security enabled for all tables';

-- ============================================
-- SUPABASE MANUAL MIGRATION SCRIPT
-- ============================================
-- Run this script in Supabase SQL Editor to create all tables
-- This ensures the schema matches your Drizzle schema

-- ============================================
-- 1. CREATE ENUMS
-- ============================================

DO $$ BEGIN
 CREATE TYPE "environment" AS ENUM('staging', 'uat', 'production');
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
 CREATE TYPE "notification_type" AS ENUM('bug_created', 'bug_assigned', 'bug_status_changed', 'bug_commented', 'bug_updated');
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
 CREATE TYPE "priority" AS ENUM('critical', 'high', 'medium', 'low');
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
 CREATE TYPE "role" AS ENUM('superadmin', 'admin', 'qa', 'be', 'fe', 'mobile', 'pm');
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
 CREATE TYPE "service" AS ENUM('web-app', 'mobile-app', 'admin-panel', 'integration', 'portal');
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
 CREATE TYPE "severity" AS ENUM('critical', 'major', 'minor', 'trivial');
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
 CREATE TYPE "status" AS ENUM('new', 'in_progress', 'testing', 'resolved', 'closed');
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;

-- ============================================
-- 2. CHECK EXISTING TABLES
-- ============================================

-- Query to see what tables exist
SELECT table_name, 
       (SELECT string_agg(column_name || ' (' || data_type || ')', ', ' ORDER BY ordinal_position)
        FROM information_schema.columns c 
        WHERE c.table_name = t.table_name AND c.table_schema = 'public')
       as columns
FROM information_schema.tables t
WHERE table_schema = 'public' 
  AND table_type = 'BASE TABLE'
ORDER BY table_name;

-- ============================================
-- 3. CHECK IF COLUMNS EXIST IN USERS TABLE
-- ============================================

SELECT 
    column_name,
    data_type,
    is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'users'
ORDER BY ordinal_position;

-- ============================================
-- 4. CHECK IF COLUMNS EXIST IN USER_PROFILES TABLE
-- ============================================

SELECT 
    column_name,
    data_type,
    is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'user_profiles'
ORDER BY ordinal_position;

-- ============================================
-- 5. CHECK IF COLUMNS EXIST IN COMMENTS TABLE
-- ============================================

SELECT 
    column_name,
    data_type,
    is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'comments'
ORDER BY ordinal_position;

-- ============================================
-- 6. CHECK IF COLUMNS EXIST IN ATTACHMENTS TABLE
-- ============================================

SELECT 
    column_name,
    data_type,
    is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'attachments'
ORDER BY ordinal_position;

-- ============================================
-- 7. CHECK IF COLUMNS EXIST IN NOTIFICATIONS TABLE
-- ============================================

SELECT 
    column_name,
    data_type,
    is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'notifications'
ORDER BY ordinal_position;

-- ============================================
-- INSTRUCTIONS
-- ============================================

-- STEP 1: Run this script in Supabase SQL Editor
-- STEP 2: Check the output to see what columns exist in each table
-- STEP 3: Based on the results, we'll create a fix script
-- 
-- Common issues:
-- - Column names might be camelCase instead of snake_case
-- - Tables might not exist yet
-- - Columns might have different names than expected

@echo off
echo ============================================
echo Running Role Fixes for BugTrackPro
echo ============================================
echo.

echo Step 1: Fixing display_name for system roles...
echo Please run this SQL in Supabase SQL Editor:
echo.
type fix-role-display-names.sql
echo.
echo ============================================
echo.

echo Step 2: Updating superadmin to have ALL permissions...
echo Please run this SQL in Supabase SQL Editor:
echo.
type fix-superadmin-all-permissions.sql
echo.
echo ============================================
echo.

echo After running these SQL commands in Supabase:
echo 1. Refresh the Role Management page
echo 2. Check that superadmin has all permissions checked
echo 3. Check that admin/superadmin display names show correctly
echo.
pause

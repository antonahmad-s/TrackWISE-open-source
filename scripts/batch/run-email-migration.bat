@echo off
echo ====================================
echo Running Email Tables Migration
echo ====================================
echo.

REM Set Supabase credentials from .env file
for /f "tokens=1,2 delims==" %%a in ('type .env ^| findstr /v "^#"') do (
    if "%%a"=="SUPABASE_URL" set SUPABASE_URL=%%b
    if "%%a"=="SUPABASE_SERVICE_ROLE_KEY" set SUPABASE_SERVICE_ROLE_KEY=%%b
    if "%%a"=="SUPABASE_ANON_KEY" set SUPABASE_ANON_KEY=%%b
)

echo Checking Supabase connection...
echo URL: %SUPABASE_URL%
echo.

REM Check if psql is available
where psql >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
    echo.
    echo ERROR: PostgreSQL client 'psql' not found!
    echo.
    echo Please install PostgreSQL or run the migration manually:
    echo 1. Go to your Supabase dashboard
    echo 2. Open SQL Editor
    echo 3. Copy and paste the content of migrations/ensure-email-tables.sql
    echo 4. Click "Run"
    echo.
    pause
    exit /b 1
)

echo Running migration via psql...
echo.

REM Extract database connection details from Supabase URL
REM This is a placeholder - you may need to adjust based on your actual connection string

echo.
echo ====================================
echo Manual Migration Required
echo ====================================
echo.
echo Please run this migration manually via Supabase Dashboard:
echo.
echo 1. Open: %SUPABASE_URL%
echo 2. Go to SQL Editor
echo 3. Copy migrations/ensure-email-tables.sql
echo 4. Paste and Run
echo.
echo File: migrations\ensure-email-tables.sql
echo.
echo Press any key to open the migration file...
pause >nul

notepad migrations\ensure-email-tables.sql

echo.
echo After running the migration, press any key to continue...
pause >nul

echo.
echo ====================================
echo Migration Guide Complete
echo ====================================
echo.

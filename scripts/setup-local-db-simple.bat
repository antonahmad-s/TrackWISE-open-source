@echo off
REM TRACKWISE - SIMPLE LOCAL DATABASE SETUP
REM Setup database lokal tanpa mengganggu production setup

echo ========================================
echo 🗄️ TRACKWISE - SIMPLE LOCAL DB SETUP
echo ========================================
echo.

echo 🔍 Checking PostgreSQL...
psql --version >nul 2>&1
if %errorlevel% neq 0 (
    echo ❌ PostgreSQL not found!
    echo 📥 Please install PostgreSQL first
    echo    Download: https://www.postgresql.org/download/windows/
    pause
    exit /b 1
)
echo ✅ PostgreSQL found
echo.

echo 📦 Creating database 'trackwise'...
psql -U postgres -h localhost -c "CREATE DATABASE trackwise;" 2>nul
if %errorlevel% neq 0 (
    echo ⚠️ Database might already exist or permission denied
    echo ℹ️ Continuing with setup...
) else (
    echo ✅ Database 'trackwise' created
)
echo.

echo 🔗 Testing connection...
psql -U postgres -d trackwise -h localhost -c "SELECT 1;" >nul 2>&1
if %errorlevel% neq 0 (
    echo ❌ Cannot connect to database!
    echo    Please check PostgreSQL is running and credentials are correct
    pause
    exit /b 1
)
echo ✅ Database connection successful
echo.

echo 🔄 Running database migration...
call npm run db:push
if %errorlevel% neq 0 (
    echo ❌ Migration failed!
    echo    You can run manually: npm run db:push
) else (
    echo ✅ Migration completed
)
echo.

echo 🎉 SETUP COMPLETED!
echo ===================
echo.
echo 📍 Database: trackwise
echo 👤 User: postgres
echo 🌐 Host: localhost:5432
echo.
echo 🚀 To start the application:
echo    npm run dev
echo.
echo 📖 See DATABASE_SETUP_GUIDE.md for more info
echo.
pause
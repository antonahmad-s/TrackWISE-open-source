@echo off
echo ===================================
echo TrackWISE - Restart Dev Server
echo ===================================
echo.
echo Stopping any running processes...
taskkill /F /IM node.exe 2>nul
timeout /t 2 /nobreak >nul

echo.
echo Starting dev server...
cd /d "%~dp0"
cd client
start "TrackWISE Client" cmd /k "npm run dev"

echo.
echo Server should be starting...
echo Check browser at: http://localhost:5173
echo Press Ctrl+C in the server window to stop
echo.
pause

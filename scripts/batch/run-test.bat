@echo off
cd "c:\Users\Anton Ahmad Susilo\Documents\Anton\QA\BugTrackPro"
start /B npm run dev
timeout /t 10 /nobreak > nul
node test-api.js
taskkill /f /im node.exe > nul 2>&1
@echo off
cd "c:\Users\Anton Ahmad Susilo\Documents\Anton\QA\BugTrackPro"
echo Starting server...
start /B npx tsx server/index.ts
timeout /t 15 /nobreak > nul
echo Running test...
node simple-test.js
echo Test complete, stopping server...
taskkill /f /im node.exe > nul 2>&1
echo Done.
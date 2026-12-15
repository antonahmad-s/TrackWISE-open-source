@echo off
REM Automated Security Scan Script for Windows
REM Runs SAST, dependency scanning, and reports findings

echo =========================================
echo 🔒 BugTrackPro Security Scan
echo =========================================
echo.

REM Create reports directory
if not exist "security-reports" mkdir security-reports

REM 1. NPM Audit
echo 📦 Running NPM Audit...
call npm audit --production --audit-level=moderate > security-reports\npm-audit.txt 2>&1
if %ERRORLEVEL% EQU 0 (
    echo ✓ No vulnerabilities found in dependencies
) else (
    echo ⚠ Vulnerabilities found in dependencies. Check security-reports\npm-audit.txt
)
echo.

REM 2. Snyk Test (if Snyk token is available)
if defined SNYK_TOKEN (
    echo 🐛 Running Snyk Scan...
    call npx snyk test --severity-threshold=high > security-reports\snyk-report.txt 2>&1
    if %ERRORLEVEL% EQU 0 (
        echo ✓ No high/critical vulnerabilities found (Snyk^)
    ) else (
        echo ⚠ Vulnerabilities found. Check security-reports\snyk-report.txt
    )
    echo.
) else (
    echo ⚠ Skipping Snyk scan (SNYK_TOKEN not set^)
    echo.
)

REM 3. ESLint Security Plugin
echo 🔍 Running ESLint Security Scan...
call npm run lint:security > security-reports\eslint-security.txt 2>&1
if %ERRORLEVEL% EQU 0 (
    echo ✓ No security issues found in code
) else (
    echo ⚠ Security issues found. Check security-reports\eslint-security.txt
)
echo.

REM 4. Check for outdated dependencies
echo 📊 Checking for outdated dependencies...
call npm outdated > security-reports\outdated-deps.txt 2>&1
if exist security-reports\outdated-deps.txt (
    echo ⚠ Outdated dependencies found. Check security-reports\outdated-deps.txt
) else (
    echo ✓ All dependencies up to date
)
echo.

REM 5. License compliance check
echo 📜 Checking license compliance...
call npx license-checker --summary --onlyAllow "MIT;Apache-2.0;BSD-2-Clause;BSD-3-Clause;ISC;0BSD" > security-reports\license-report.txt 2>&1
if %ERRORLEVEL% EQU 0 (
    echo ✓ All licenses compliant
) else (
    echo ⚠ License issues found. Check security-reports\license-report.txt
)
echo.

REM 6. TypeScript type checking
echo 🔧 Running TypeScript type checking...
call npm run check > security-reports\typescript-check.txt 2>&1
if %ERRORLEVEL% EQU 0 (
    echo ✓ No type errors
) else (
    echo ⚠ Type errors found. Check security-reports\typescript-check.txt
)
echo.

REM 7. Generate summary report
echo 📄 Generating summary report...
(
echo # Security Scan Summary
echo.
echo **Date:** %date% %time%
echo.
echo ## Results
echo.
echo ### NPM Audit
type security-reports\npm-audit.txt 2^>nul ^| findstr /V /C:"" ^| more +10
echo.
echo ### ESLint Security
type security-reports\eslint-security.txt 2^>nul ^| findstr /V /C:"" ^| more +10
echo.
echo ### Outdated Dependencies
type security-reports\outdated-deps.txt 2^>nul
echo.
echo ### License Compliance
type security-reports\license-report.txt 2^>nul ^| findstr /V /C:"" ^| more +10
echo.
echo ## Recommendations
echo.
echo 1. Review and update outdated dependencies
echo 2. Fix any high/critical vulnerabilities immediately
echo 3. Ensure all security headers are configured
echo 4. Run DAST scan on staging environment
echo.
echo ## Next Steps
echo.
echo - [ ] Review security reports
echo - [ ] Create GitHub issues for vulnerabilities
echo - [ ] Update dependencies
echo - [ ] Re-run scan after fixes
) > security-reports\SUMMARY.md

echo ✓ Summary report generated: security-reports\SUMMARY.md
echo.

REM Final summary
echo =========================================
echo 🏁 Security Scan Complete
echo =========================================
echo.
echo Reports saved to: .\security-reports\
echo.
echo Review files:
echo   - npm-audit.txt
echo   - eslint-security.txt
echo   - outdated-deps.txt
echo   - license-report.txt
echo   - SUMMARY.md
echo.

REM Check if any critical issues found
findstr /C:"critical" security-reports\npm-audit.txt >nul 2>&1
if %ERRORLEVEL% EQU 0 (
    echo ❌ CRITICAL VULNERABILITIES FOUND
    echo Action required: Fix critical vulnerabilities immediately
    exit /b 1
) else (
    echo ✅ No critical vulnerabilities found
    exit /b 0
)

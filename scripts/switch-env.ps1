param(
    [Parameter(Mandatory=$true)]
    [ValidateSet("local", "prod")]
    [string]$Environment
)

Write-Host "================================================" -ForegroundColor Cyan
Write-Host "TRACKWISE - Environment Switcher" -ForegroundColor Cyan
Write-Host "================================================" -ForegroundColor Cyan
Write-Host ""

if ($Environment -eq "local") {
    # Switch to local development
    Write-Host "Switching to LOCAL DEVELOPMENT..." -ForegroundColor Yellow
    
    if (Test-Path ".env.local") {
        Copy-Item ".env.local" ".env" -Force
        Write-Host "SUCCESS: Switched to LOCAL environment" -ForegroundColor Green
        Write-Host ""
        Write-Host "Database: Local PostgreSQL (localhost:5432/trackwise)" -ForegroundColor Cyan
        Write-Host "Base URL: http://localhost:5000" -ForegroundColor Cyan
        Write-Host "Environment: development" -ForegroundColor Cyan
        Write-Host ""
        Write-Host "Next steps:" -ForegroundColor Magenta
        Write-Host "1. Make sure PostgreSQL is running" -ForegroundColor White
        Write-Host "2. Create database if not exists: psql -U postgres -c 'CREATE DATABASE trackwise;'" -ForegroundColor White
        Write-Host "3. Run migration: npm run db:push" -ForegroundColor White
        Write-Host "4. Start server: npm run dev" -ForegroundColor White
    } else {
        Write-Host "ERROR: .env.local not found!" -ForegroundColor Red
        Write-Host "Please create .env.local first" -ForegroundColor Yellow
        exit 1
    }

} elseif ($Environment -eq "prod") {
    # Switch to production
    Write-Host "Switching to PRODUCTION..." -ForegroundColor Yellow
    
    if (Test-Path ".env.prod") {
        Copy-Item ".env.prod" ".env" -Force
        Write-Host "SUCCESS: Switched to PRODUCTION environment" -ForegroundColor Green
        Write-Host ""
        Write-Host "Database: Supabase PostgreSQL" -ForegroundColor Cyan
        Write-Host "Base URL: https://your-app.example.com" -ForegroundColor Cyan
        Write-Host "Environment: production" -ForegroundColor Cyan
        Write-Host ""
        Write-Host "Next steps:" -ForegroundColor Magenta
        Write-Host "1. Build: npm run build" -ForegroundColor White
        Write-Host "2. Deploy backend: npm run deploy:worker" -ForegroundColor White
        Write-Host "3. Deploy frontend: npm run deploy:pages" -ForegroundColor White
    } else {
        Write-Host "ERROR: .env.prod not found!" -ForegroundColor Red
        Write-Host "Please create .env.prod first" -ForegroundColor Yellow
        exit 1
    }
}

Write-Host ""
Write-Host "================================================" -ForegroundColor Cyan
Write-Host "Environment switch completed!" -ForegroundColor Green
Write-Host "================================================" -ForegroundColor Cyan</content>
<parameter name="filePath">c:\Users\Anton Ahmad Susilo\Documents\Anton\QA\BugTrackPro\switch-env.ps1
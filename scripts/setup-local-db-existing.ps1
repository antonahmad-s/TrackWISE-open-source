# TRACKWISE - QUICK LOCAL DB CONFIG (FIXED)
# Setup konfigurasi database lokal tanpa membuat database baru

Write-Host "TRACKWISE - QUICK LOCAL DB CONFIG" -ForegroundColor Cyan
Write-Host "===================================" -ForegroundColor Cyan

# Get database credentials
Write-Host "Database Configuration" -ForegroundColor Yellow
Write-Host "======================" -ForegroundColor Yellow

$postgresUser = Read-Host "Enter PostgreSQL username (default: postgres)"
if ([string]::IsNullOrWhiteSpace($postgresUser)) {
    $postgresUser = "postgres"
}

$postgresPassword = Read-Host "Enter PostgreSQL password" -AsSecureString
$postgresPasswordPlain = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($postgresPassword))

$dbName = Read-Host "Enter existing database name (default: trackwise)"
if ([string]::IsNullOrWhiteSpace($dbName)) {
    $dbName = "trackwise"
}

# Test connection
Write-Host "" -ForegroundColor White
Write-Host "Testing database connection..." -ForegroundColor Yellow

$env:PGPASSWORD = $postgresPasswordPlain
try {
    $testResult = psql -U $postgresUser -h localhost -d $dbName -c "SELECT 1;" 2>$null
    if ($LASTEXITCODE -eq 0) {
        Write-Host "Database connection successful" -ForegroundColor Green
        Write-Host "Connected to database: $dbName" -ForegroundColor Cyan
    } else {
        throw "Connection failed"
    }
} catch {
    Write-Host "Database connection failed!" -ForegroundColor Red
    Write-Host "Please check:" -ForegroundColor Yellow
    Write-Host "- PostgreSQL is running" -ForegroundColor White
    Write-Host "- Database '$dbName' exists" -ForegroundColor White
    Write-Host "- Username/password is correct" -ForegroundColor White
    exit 1
}

# Update .env.local file
Write-Host "" -ForegroundColor White
Write-Host "Updating .env.local configuration..." -ForegroundColor Yellow

$envFile = ".env.local"
if (Test-Path $envFile) {
    # Simple URL encoding for password
    $encodedPassword = $postgresPasswordPlain -replace '!', '%21' -replace '@', '%40' -replace '#', '%23'

    $databaseUrl = "postgresql://$postgresUser`:$encodedPassword@localhost:5432/$dbName"

    # Update DATABASE_URL in .env.local
    $envContent = Get-Content $envFile -Raw
    $envContent = $envContent -replace '(?m)^DATABASE_URL=.*$', "DATABASE_URL=$databaseUrl"
    Set-Content $envFile $envContent

    Write-Host "Updated DATABASE_URL in .env.local" -ForegroundColor Green
    Write-Host "URL: $databaseUrl" -ForegroundColor Gray
} else {
    Write-Host ".env.local not found!" -ForegroundColor Red
    Write-Host "Please run: .\switch-env.ps1 -Environment local" -ForegroundColor Yellow
    exit 1
}

# Switch to local environment
Write-Host "" -ForegroundColor White
Write-Host "Switching to local environment..." -ForegroundColor Yellow
try {
    .\switch-env.ps1 -Environment local
    Write-Host "Environment switched to local" -ForegroundColor Green
} catch {
    Write-Host "Could not switch environment automatically" -ForegroundColor Yellow
    Write-Host "Run manually: .\switch-env.ps1 -Environment local" -ForegroundColor White
}

# Run database migration (optional)
Write-Host "" -ForegroundColor White
$runMigration = Read-Host "Run database migration? (y/n, default: y)"
if ([string]::IsNullOrWhiteSpace($runMigration) -or $runMigration.ToLower() -eq "y") {
    Write-Host "Running database migration..." -ForegroundColor Yellow
    try {
        npm run db:push
        if ($LASTEXITCODE -eq 0) {
            Write-Host "Database migration completed" -ForegroundColor Green
        } else {
            throw "Migration failed"
        }
    } catch {
        Write-Host "Database migration failed!" -ForegroundColor Red
        Write-Host "You can run manually: npm run db:push" -ForegroundColor Yellow
    }
} else {
    Write-Host "Skipping database migration" -ForegroundColor Blue
}

# Final instructions
Write-Host "" -ForegroundColor White
Write-Host "CONFIGURATION COMPLETED!" -ForegroundColor Green
Write-Host "=========================" -ForegroundColor Green
Write-Host "" -ForegroundColor White
Write-Host "Database: $dbName" -ForegroundColor Cyan
Write-Host "User: $postgresUser" -ForegroundColor Cyan
Write-Host "Connection: localhost:5432" -ForegroundColor Cyan
Write-Host "" -ForegroundColor White
Write-Host "To start the application:" -ForegroundColor Magenta
Write-Host "npm run dev" -ForegroundColor White
Write-Host "" -ForegroundColor White
Write-Host "See DATABASE_SETUP_GUIDE.md for more options" -ForegroundColor Blue</content>
<parameter name="filePath">c:\Users\Anton Ahmad Susilo\Documents\Anton\QA\BugTrackPro\setup-local-db-existing-fixed.ps1
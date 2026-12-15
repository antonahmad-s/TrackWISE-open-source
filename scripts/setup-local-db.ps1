# TRACKWISE - LOCAL DATABASE SETUP SCRIPT
# Run this script to setup local PostgreSQL database

Write-Host "🗄️ TRACKWISE - LOCAL DATABASE SETUP" -ForegroundColor Cyan
Write-Host "=====================================" -ForegroundColor Cyan

# Check if PostgreSQL is installed
Write-Host "🔍 Checking PostgreSQL installation..." -ForegroundColor Yellow
try {
    $pgVersion = psql --version 2>$null
    if ($LASTEXITCODE -eq 0) {
        Write-Host "✅ PostgreSQL found: $pgVersion" -ForegroundColor Green
    } else {
        throw "PostgreSQL not found"
    }
} catch {
    Write-Host "❌ PostgreSQL not found!" -ForegroundColor Red
    Write-Host "" -ForegroundColor White
    Write-Host "📥 Please install PostgreSQL first:" -ForegroundColor Yellow
    Write-Host "   Windows: https://www.postgresql.org/download/windows/" -ForegroundColor White
    Write-Host "   Chocolatey: choco install postgresql" -ForegroundColor White
    Write-Host "   WSL/Linux: sudo apt install postgresql postgresql-contrib" -ForegroundColor White
    exit 1
}

# Check if PostgreSQL service is running
Write-Host "🔍 Checking PostgreSQL service..." -ForegroundColor Yellow
try {
    $serviceStatus = Get-Service -Name postgresql* -ErrorAction Stop
    if ($serviceStatus.Status -eq "Running") {
        Write-Host "✅ PostgreSQL service is running" -ForegroundColor Green
    } else {
        Write-Host "⚠️ PostgreSQL service is not running" -ForegroundColor Yellow
        Write-Host "   Starting PostgreSQL service..." -ForegroundColor White
        Start-Service -Name $serviceStatus.Name
        Start-Sleep -Seconds 3
        Write-Host "✅ PostgreSQL service started" -ForegroundColor Green
    }
} catch {
    Write-Host "⚠️ Could not check PostgreSQL service status" -ForegroundColor Yellow
    Write-Host "   Make sure PostgreSQL is running manually" -ForegroundColor White
}

# Get database credentials
Write-Host "" -ForegroundColor White
Write-Host "🔑 Database Setup" -ForegroundColor Yellow
Write-Host "=================" -ForegroundColor Yellow

$postgresUser = Read-Host "Enter PostgreSQL username (default: postgres)"
if ([string]::IsNullOrWhiteSpace($postgresUser)) {
    $postgresUser = "postgres"
}

$postgresPassword = Read-Host "Enter PostgreSQL password" -AsSecureString
$postgresPasswordPlain = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($postgresPassword))

$dbName = Read-Host "Enter database name (default: trackwise)"
if ([string]::IsNullOrWhiteSpace($dbName)) {
    $dbName = "trackwise"
}

# Test connection
Write-Host "" -ForegroundColor White
Write-Host "🔗 Testing database connection..." -ForegroundColor Yellow

$env:PGPASSWORD = $postgresPasswordPlain
try {
    $testResult = psql -U $postgresUser -h localhost -c "SELECT version();" 2>$null
    if ($LASTEXITCODE -eq 0) {
        Write-Host "✅ Database connection successful" -ForegroundColor Green
    } else {
        throw "Connection failed"
    }
} catch {
    Write-Host "❌ Database connection failed!" -ForegroundColor Red
    Write-Host "   Please check your credentials and try again" -ForegroundColor Yellow
    exit 1
}

# Create database if it doesn't exist
Write-Host "📦 Creating database '$dbName'..." -ForegroundColor Yellow
try {
    $createResult = psql -U $postgresUser -h localhost -c "CREATE DATABASE $dbName;" 2>$null
    if ($LASTEXITCODE -eq 0) {
        Write-Host "✅ Database '$dbName' created successfully" -ForegroundColor Green
    } elseif ($createResult -match "already exists") {
        Write-Host "ℹ️ Database '$dbName' already exists" -ForegroundColor Blue
    } else {
        throw "Database creation failed"
    }
} catch {
    Write-Host "❌ Failed to create database!" -ForegroundColor Red
    Write-Host "   Error: $_" -ForegroundColor Red
    exit 1
}

# Update .env.local file
Write-Host "" -ForegroundColor White
Write-Host "⚙️ Updating environment configuration..." -ForegroundColor Yellow

$envFile = ".env.local"
if (Test-Path $envFile) {
    # Encode special characters in password
    $encodedPassword = $postgresPasswordPlain -replace '!', '%21' -replace '@', '%40' -replace '#', '%23' -replace '\$', '%24' -replace '%', '%25' -replace '&', '%26' -replace '\*', '%2A'

    $databaseUrl = "postgresql://$postgresUser`:$encodedPassword@localhost:5432/$dbName"

    # Update DATABASE_URL in .env.local
    $envContent = Get-Content $envFile -Raw
    $envContent = $envContent -replace '(?m)^DATABASE_URL=.*$', "DATABASE_URL=$databaseUrl"
    Set-Content $envFile $envContent

    Write-Host "✅ Updated DATABASE_URL in .env.local" -ForegroundColor Green
} else {
    Write-Host "⚠️ .env.local not found. Please create it first." -ForegroundColor Yellow
    Write-Host "   Copy from .env.example or run switch-env.ps1 first" -ForegroundColor White
}

# Run database migration
Write-Host "" -ForegroundColor White
Write-Host "🔄 Running database migration..." -ForegroundColor Yellow

try {
    # Switch to local environment first
    .\switch-env.ps1 -Environment local

    # Run migration
    npm run db:push

    if ($LASTEXITCODE -eq 0) {
        Write-Host "✅ Database migration completed successfully" -ForegroundColor Green
    } else {
        throw "Migration failed"
    }
} catch {
    Write-Host "❌ Database migration failed!" -ForegroundColor Red
    Write-Host "   You can run migration manually later with: npm run db:push" -ForegroundColor Yellow
}

# Final instructions
Write-Host "" -ForegroundColor White
Write-Host "🎉 LOCAL DATABASE SETUP COMPLETED!" -ForegroundColor Green
Write-Host "===================================" -ForegroundColor Green
Write-Host "" -ForegroundColor White
Write-Host "📍 Database: $dbName" -ForegroundColor Cyan
Write-Host "👤 User: $postgresUser" -ForegroundColor Cyan
Write-Host "🌐 Host: localhost:5432" -ForegroundColor Cyan
Write-Host "" -ForegroundColor White
Write-Host "🚀 To start the application:" -ForegroundColor Magenta
Write-Host "   .\switch-env.ps1 -Environment local" -ForegroundColor White
Write-Host "   npm run dev" -ForegroundColor White
Write-Host "" -ForegroundColor White
Write-Host "📖 For more information, see: DATABASE_SETUP_GUIDE.md" -ForegroundColor Blue</content>
<parameter name="filePath">c:\Users\Anton Ahmad Susilo\Documents\Anton\QA\BugTrackPro\setup-local-db.ps1
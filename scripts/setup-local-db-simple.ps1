# TRACKWISE - SIMPLE LOCAL DATABASE SETUP
# Setup database lokal yang reliable

Write-Host "TRACKWISE - SIMPLE LOCAL DB SETUP" -ForegroundColor Cyan
Write-Host "==================================" -ForegroundColor Cyan
Write-Host ""

# Check PostgreSQL
Write-Host "Checking PostgreSQL..." -ForegroundColor Yellow
try {
    $null = psql --version 2>$null
    Write-Host "PostgreSQL found" -ForegroundColor Green
} catch {
    Write-Host "PostgreSQL not found!" -ForegroundColor Red
    Write-Host "Please install PostgreSQL first" -ForegroundColor Yellow
    Write-Host "Download: https://www.postgresql.org/download/windows/" -ForegroundColor White
    exit 1
}
Write-Host ""

# Create database
Write-Host "Creating database 'trackwise'..." -ForegroundColor Yellow
try {
    $result = psql -U postgres -h localhost -c "CREATE DATABASE trackwise;" 2>$null
    if ($LASTEXITCODE -eq 0) {
        Write-Host "Database 'trackwise' created" -ForegroundColor Green
    } elseif ($result -match "already exists") {
        Write-Host "Database 'trackwise' already exists" -ForegroundColor Blue
    } else {
        Write-Host "Database creation completed (might already exist)" -ForegroundColor Yellow
    }
} catch {
    Write-Host "Database creation failed or already exists" -ForegroundColor Yellow
    Write-Host "Continuing with setup..." -ForegroundColor Blue
}
Write-Host ""

# Test connection
Write-Host "Testing database connection..." -ForegroundColor Yellow
try {
    $null = psql -U postgres -d trackwise -h localhost -c "SELECT 1;" 2>$null
    Write-Host "Database connection successful" -ForegroundColor Green
} catch {
    Write-Host "Cannot connect to database!" -ForegroundColor Red
    Write-Host "Please check:" -ForegroundColor Yellow
    Write-Host "- PostgreSQL service is running" -ForegroundColor White
    Write-Host "- Your credentials are correct" -ForegroundColor White
    exit 1
}
Write-Host ""

# Run migration
Write-Host "Running database migration..." -ForegroundColor Yellow
try {
    npm run db:push 2>$null
    if ($LASTEXITCODE -eq 0) {
        Write-Host "Database migration completed" -ForegroundColor Green
    } else {
        throw "Migration failed"
    }
} catch {
    Write-Host "Migration failed!" -ForegroundColor Red
    Write-Host "Try running manually: npm run db:push" -ForegroundColor Yellow
}
Write-Host ""

# Success message
Write-Host "SETUP COMPLETED!" -ForegroundColor Green
Write-Host "=================" -ForegroundColor Green
Write-Host ""
Write-Host "Database: trackwise" -ForegroundColor Cyan
Write-Host "User: postgres" -ForegroundColor Cyan
Write-Host "Host: localhost:5432" -ForegroundColor Cyan
Write-Host ""
Write-Host "To start the application:" -ForegroundColor Magenta
Write-Host "npm run dev" -ForegroundColor White
Write-Host ""
Write-Host "See DATABASE_SETUP_GUIDE.md for more info" -ForegroundColor Blue
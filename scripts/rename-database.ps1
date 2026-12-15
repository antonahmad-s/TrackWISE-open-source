# PowerShell script to rename PostgreSQL database
# This will prompt for password

Write-Host "Renaming PostgreSQL database: bugtrackpro -> trackwise"
Write-Host ""

$pgPath = "C:\Program Files\PostgreSQL\17\bin\psql.exe"
$sqlFile = "rename-database.sql"

Write-Host "Step 1: Terminating existing connections..."
& $pgPath -U postgres -d postgres -c "SELECT pg_terminate_backend(pg_stat_activity.pid) FROM pg_stat_activity WHERE pg_stat_activity.datname = 'bugtrackpro' AND pid <> pg_backend_pid();"

Write-Host ""
Write-Host "Step 2: Renaming database..."
& $pgPath -U postgres -d postgres -c "ALTER DATABASE bugtrackpro RENAME TO trackwise;"

Write-Host ""
Write-Host "Step 3: Verifying database exists..."
& $pgPath -U postgres -d postgres -c "\l trackwise"

Write-Host ""
Write-Host "Database rename complete!"
Write-Host "You can now test the application with: npm run dev"

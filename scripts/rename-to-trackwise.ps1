# Script to rename BugTrackPro to TrackWise
# Author: Anton Ahmad Susilo
# Date: October 15, 2025

Write-Host "Starting rename from BugTrackPro to TrackWise..." -ForegroundColor Cyan
Write-Host ""

# Define file patterns to include
$includePatterns = @(
    "*.ts", "*.tsx", "*.js", "*.jsx", "*.cjs", "*.mjs",
    "*.json", "*.md", "*.env*", "*.txt", "*.sh", "*.bat",
    "*.yml", "*.yaml", "*.html", "*.css", "*.sql"
)

# Define directories to exclude
$excludeDirs = @(
    "node_modules", ".git", "dist", "build", ".vscode", 
    ".idea", "coverage", ".next", "out"
)

# Build exclude pattern
$excludePattern = $excludeDirs -join '|'

# Get all files
Write-Host "Scanning files..." -ForegroundColor Yellow
$files = Get-ChildItem -Path . -Recurse -File -Include $includePatterns | 
    Where-Object { $_.DirectoryName -notmatch $excludePattern }

Write-Host "Found $($files.Count) files to process" -ForegroundColor Green
Write-Host ""

# Replacement mapping
$replacements = @{
    'BugTrackPro'       = 'TrackWise'
    'bugtrackpro'       = 'trackwise'
    'bugtrack'          = 'trackwise'
    'BugTrack'          = 'TrackWise'
    'bugTrack'          = 'trackWise'
    'BugTracker'        = 'TrackWise'
    'bugtracker'        = 'trackwise'
    'BUGTRACKPRO'       = 'TRACKWISE'
    'BUGTRACK'          = 'TRACKWISE'
}

$changedFiles = 0
$totalReplacements = 0

foreach ($file in $files) {
    try {
        $content = Get-Content -Path $file.FullName -Raw -ErrorAction Stop
        $originalContent = $content
        $fileReplacements = 0
        
        # Apply all replacements
        foreach ($key in $replacements.Keys) {
            $value = $replacements[$key]
            if ($content -match [regex]::Escape($key)) {
                $count = ([regex]::Matches($content, [regex]::Escape($key))).Count
                $content = $content -replace [regex]::Escape($key), $value
                $fileReplacements += $count
            }
        }
        
        # Save if changed
        if ($content -ne $originalContent) {
            Set-Content -Path $file.FullName -Value $content -NoNewline -ErrorAction Stop
            $changedFiles++
            $totalReplacements += $fileReplacements
            
            $relativePath = $file.FullName.Replace((Get-Location).Path + "\", "")
            Write-Host "  Changed: $relativePath ($fileReplacements replacements)" -ForegroundColor Cyan
        }
    }
    catch {
        Write-Host "  Error processing $($file.FullName): $_" -ForegroundColor Red
    }
}

Write-Host ""
Write-Host "============================================================" -ForegroundColor Green
Write-Host "Rename Complete!" -ForegroundColor Green
Write-Host "============================================================" -ForegroundColor Green
Write-Host "Files changed: $changedFiles" -ForegroundColor Yellow
Write-Host "Total replacements: $totalReplacements" -ForegroundColor Yellow
Write-Host ""
Write-Host "Next steps:" -ForegroundColor Cyan
Write-Host "  1. Review changes: git diff" -ForegroundColor White
Write-Host "  2. Test the application" -ForegroundColor White
Write-Host "  3. Commit changes: git add -A && git commit -m 'Rebrand from BugTrackPro to TrackWise'" -ForegroundColor White
Write-Host "  4. Create new GitHub repository named 'TrackWise'" -ForegroundColor White
Write-Host "  5. Push to new repository" -ForegroundColor White
Write-Host ""

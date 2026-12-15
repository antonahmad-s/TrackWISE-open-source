# ⚡ QUICK CLEANUP SCRIPT - TrackWISE
# Run this BEFORE committing to GitHub
# Windows PowerShell version

Write-Host "🚀 TrackWISE - Pre-commit Security Cleanup" -ForegroundColor Cyan
Write-Host "==========================================" -ForegroundColor Cyan
Write-Host ""

# Step 1: Check for sensitive files STAGED for commit
Write-Host "🔍 Step 1: Checking for staged sensitive files..." -ForegroundColor Yellow

$sensitivePatterns = @(
    "admin_login_response\.json",
    "BugTrackPro-API\.postman_collection\.json",
    "email-provider-settings\.json",
    "security-assessment-report\.json",
    "security-check-report\.json",
    "security-checks\.log",
    "\.env$",
    "\.env\.local",
    "\.env\.prod",
    "\.env\.production",
    "\.env\.production\.backend"
)

$stagedSensitive = 0
try {
    $stagedFiles = git diff --cached --name-only 2>$null
    if ($stagedFiles) {
        foreach ($pattern in $sensitivePatterns) {
            $matchedFiles = $stagedFiles | Where-Object { $_ -match $pattern }
            foreach ($file in $matchedFiles) {
                Write-Host "   🔴 STAGED: $file" -ForegroundColor Red
                $stagedSensitive++
            }
        }
    }
} catch {
    # Git not available
}

if ($stagedSensitive -eq 0) {
    Write-Host "   ✅ No sensitive files staged for commit" -ForegroundColor Green
} else {
    Write-Host ""
    Write-Host "   🔴 CRITICAL: $stagedSensitive sensitive file(s) staged!" -ForegroundColor Red
    Write-Host "   These files should NOT be committed to GitHub" -ForegroundColor Red
}

# Step 2: Verify .gitignore has required patterns
Write-Host ""
Write-Host "🔍 Step 2: Verifying .gitignore..." -ForegroundColor Yellow

$missing = 0
if (Test-Path ".gitignore") {
    $gitignoreContent = Get-Content ".gitignore" -Raw
    
    $requiredPatterns = @(
        "\.env",
        "security-.*\.json",
        "security-.*\.log",
        "admin_.*\.json",
        "security-check-report\.json",
        "security-checks\.log"
    )
    
    foreach ($pattern in $requiredPatterns) {
        if ($gitignoreContent -notmatch $pattern) {
            Write-Host "   ⚠️  Missing pattern: $pattern" -ForegroundColor Yellow
            $missing++
        }
    }
    
    if ($missing -eq 0) {
        Write-Host "   ✅ All required patterns in .gitignore" -ForegroundColor Green
    } else {
        Write-Host "   ⚠️  $missing pattern(s) should be added to .gitignore" -ForegroundColor Yellow
    }
} else {
    Write-Host "   ❌ .gitignore not found!" -ForegroundColor Red
    $missing = 1
}

# Step 3: Search for exposed secrets in STAGED files only
Write-Host ""
Write-Host "🔍 Step 3: Scanning staged files for secrets..." -ForegroundColor Yellow

$foundSecrets = 0
try {
    $stagedCodeFiles = git diff --cached --name-only 2>$null | Where-Object { 
        $_ -match '\.(ts|tsx|js|jsx|json|env)$' 
    }
    
    if ($stagedCodeFiles) {
        $stagedContent = git diff --cached 2>$null | Out-String
        
        if ($stagedContent -match "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9") {
            Write-Host "   ⚠️  Found Supabase/JWT keys in staged files" -ForegroundColor Red
            $foundSecrets++
        }
        
        if ($stagedContent -match "mlsn\.") {
            Write-Host "   ⚠️  Found MailerSend keys in staged files" -ForegroundColor Red
            $foundSecrets++
        }
        
        if ($stagedContent -match "AIza") {
            Write-Host "   ⚠️  Found Gemini API keys in staged files" -ForegroundColor Red
            $foundSecrets++
        }
    }
} catch {
    # Git not available
}

if ($foundSecrets -eq 0) {
    Write-Host "   ✅ No secrets in staged files" -ForegroundColor Green
} else {
    Write-Host ""
    Write-Host "   🔴 CRITICAL: Found secrets in $foundSecrets categories!" -ForegroundColor Red
    Write-Host "   Remove these before committing!" -ForegroundColor Red
}

# Step 4: Verify tracked files (files in git index)
Write-Host ""
Write-Host "🔍 Step 4: Checking tracked files..." -ForegroundColor Yellow

$trackedSensitive = 0
try {
    $trackedFiles = git ls-files 2>$null | Where-Object {
        $_ -match '\.(env|env\.local|env\.prod)$' -or
        $_ -match 'security-check-report\.json' -or
        $_ -match 'security-checks\.log' -or
        $_ -match 'admin_.*\.json'
    }
    
    if ($trackedFiles) {
        Write-Host "   🔴 WARNING: Sensitive files tracked by git:" -ForegroundColor Red
        foreach ($file in $trackedFiles) {
            Write-Host "      - $file" -ForegroundColor Red
            $trackedSensitive++
        }
        Write-Host ""
        Write-Host "   Run: git rm --cached <file> to untrack" -ForegroundColor Yellow
    } else {
        Write-Host "   ✅ No sensitive files tracked by git" -ForegroundColor Green
    }
} catch {
    Write-Host "   ℹ️  Git not available" -ForegroundColor Gray
}

# Step 5: Clean build artifacts
Write-Host ""
Write-Host "🔍 Step 5: Cleaning build artifacts..." -ForegroundColor Yellow

$artifactDirs = @("dist", ".vite", "test-results", "playwright-report", "coverage", ".wrangler")
$cleaned = 0

foreach ($dir in $artifactDirs) {
    if (Test-Path $dir) {
        Remove-Item -Path $dir -Recurse -Force -ErrorAction SilentlyContinue
        $cleaned++
        Write-Host "   🗑️  Removed $dir" -ForegroundColor Gray
    }
}

if ($cleaned -gt 0) {
    Write-Host "   ✅ Cleaned $cleaned artifact director(ies)" -ForegroundColor Green
} else {
    Write-Host "   ✅ No artifacts to clean" -ForegroundColor Green
}

# Summary
Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "📊 SECURITY CHECK SUMMARY" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan

# Count critical issues only
$criticalIssues = $stagedSensitive + $foundSecrets + $trackedSensitive

if ($criticalIssues -eq 0) {
    Write-Host ""
    Write-Host "✅ ALL SECURITY CHECKS PASSED!" -ForegroundColor Green
    Write-Host "   Safe to commit/push to GitHub" -ForegroundColor Green
    Write-Host ""
    
    # Info about files in workspace (not blocking)
    $workspaceInfo = 0
    if ((Test-Path ".env") -or (Test-Path ".env.local")) {
        Write-Host "ℹ️  Note: .env files exist in workspace (OK - they're gitignored)" -ForegroundColor Gray
        $workspaceInfo++
    }
    if ((Test-Path "security-check-report.json") -or (Test-Path "security-checks.log")) {
        Write-Host "ℹ️  Note: Security report files exist (OK - they're gitignored)" -ForegroundColor Gray
        $workspaceInfo++
    }
    if ($workspaceInfo -gt 0) { Write-Host "" }
    
    exit 0
} else {
    Write-Host ""
    Write-Host "🔴 FOUND $criticalIssues CRITICAL ISSUE(S)" -ForegroundColor Red
    Write-Host ""
    if ($stagedSensitive -gt 0) {
        Write-Host "   • $stagedSensitive sensitive file(s) staged for commit" -ForegroundColor Red
    }
    if ($foundSecrets -gt 0) {
        Write-Host "   • $foundSecrets secret pattern(s) in staged files" -ForegroundColor Red
    }
    if ($trackedSensitive -gt 0) {
        Write-Host "   • $trackedSensitive sensitive file(s) tracked by git" -ForegroundColor Red
    }
    Write-Host ""
    Write-Host "🚫 COMMIT/PUSH BLOCKED until issues are resolved!" -ForegroundColor Red
    Write-Host ""
    Write-Host "📚 How to fix:" -ForegroundColor Cyan
    if ($stagedSensitive -gt 0) {
        Write-Host "   • Run: git reset HEAD <file> to unstage" -ForegroundColor White
    }
    if ($trackedSensitive -gt 0) {
        Write-Host "   • Run: git rm --cached <file> to untrack" -ForegroundColor White
    }
    if ($foundSecrets -gt 0) {
        Write-Host "   • Remove hardcoded secrets from code" -ForegroundColor White
    }
    Write-Host ""
    
    exit $criticalIssues
}

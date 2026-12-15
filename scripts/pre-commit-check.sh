#!/bin/bash
# ⚡ QUICK CLEANUP SCRIPT - TrackWISE
# Run this BEFORE committing to GitHub
# Linux/Mac version

echo "🚀 TrackWISE - Pre-commit Security Cleanup"
echo "=========================================="
echo ""

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
GRAY='\033[0;37m'
NC='\033[0m' # No Color

# Step 1: Check for sensitive files STAGED for commit (not just in workspace)
echo -e "${YELLOW}🔍 Step 1: Checking for staged sensitive files...${NC}"

SENSITIVE_PATTERNS=(
    "admin_login_response.json"
    "BugTrackPro-API.postman_collection.json"
    "data/email-provider-settings.json"
    "security-assessment-report.json"
    "security-check-report.json"
    "security-checks.log"
    ".env$"
    ".env.local"
    ".env.prod"
    ".env.production"
    ".env.production.backend"
)

STAGED_SENSITIVE=0
if command -v git &> /dev/null; then
    for pattern in "${SENSITIVE_PATTERNS[@]}"; do
        if git diff --cached --name-only 2>/dev/null | grep -q "$pattern"; then
            matched_files=$(git diff --cached --name-only 2>/dev/null | grep "$pattern")
            for file in $matched_files; do
                echo -e "   ${RED}🔴 STAGED: $file${NC}"
                ((STAGED_SENSITIVE++))
            done
        fi
    done
fi

if [ $STAGED_SENSITIVE -eq 0 ]; then
    echo -e "   ${GREEN}✅ No sensitive files staged for commit${NC}"
else
    echo ""
    echo -e "   ${RED}🔴 CRITICAL: $STAGED_SENSITIVE sensitive file(s) staged!${NC}"
    echo -e "   ${RED}These files should NOT be committed to GitHub${NC}"
fi

# Step 2: Verify .gitignore has required patterns
echo ""
echo -e "${YELLOW}🔍 Step 2: Verifying .gitignore...${NC}"

if [ -f ".gitignore" ]; then
    REQUIRED_PATTERNS=(
        "\.env"
        "security-.*\.json"
        "security-.*\.log"
        "admin_.*\.json"
        "security-check-report\.json"
        "security-checks\.log"
    )
    MISSING=0
    
    for pattern in "${REQUIRED_PATTERNS[@]}"; do
        if ! grep -qE "$pattern" .gitignore; then
            echo -e "   ${YELLOW}⚠️  Missing pattern: $pattern${NC}"
            ((MISSING++))
        fi
    done
    
    if [ $MISSING -eq 0 ]; then
        echo -e "   ${GREEN}✅ All required patterns in .gitignore${NC}"
    else
        echo -e "   ${YELLOW}⚠️  $MISSING pattern(s) should be added to .gitignore${NC}"
    fi
else
    echo -e "   ${RED}❌ .gitignore not found!${NC}"
    MISSING=1
fi

# Step 3: Search for exposed secrets in STAGED files only
echo ""
echo -e "${YELLOW}🔍 Step 3: Scanning staged files for secrets...${NC}"

FOUND_SECRETS=0

if command -v git &> /dev/null; then
    STAGED_FILES=$(git diff --cached --name-only 2>/dev/null | grep -E '\.(ts|tsx|js|jsx|json|env)$' || true)
    
    if [ -n "$STAGED_FILES" ]; then
        # Check staged files for secret patterns
        if echo "$STAGED_FILES" | xargs grep -l "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9" 2>/dev/null | head -1; then
            echo -e "   ${RED}⚠️  Found Supabase/JWT keys in staged files${NC}"
            ((FOUND_SECRETS++))
        fi
        
        if echo "$STAGED_FILES" | xargs grep -l "mlsn\." 2>/dev/null | head -1; then
            echo -e "   ${RED}⚠️  Found MailerSend keys in staged files${NC}"
            ((FOUND_SECRETS++))
        fi
        
        if echo "$STAGED_FILES" | xargs grep -l "AIza" 2>/dev/null | head -1; then
            echo -e "   ${RED}⚠️  Found Gemini API keys in staged files${NC}"
            ((FOUND_SECRETS++))
        fi
    fi
fi

if [ $FOUND_SECRETS -eq 0 ]; then
    echo -e "   ${GREEN}✅ No secrets in staged files${NC}"
else
    echo ""
    echo -e "   ${RED}🔴 CRITICAL: Found secrets in $FOUND_SECRETS categories!${NC}"
    echo -e "   ${RED}Remove these before committing!${NC}"
fi

# Step 4: Verify tracked files (files in git index)
echo ""
echo -e "${YELLOW}🔍 Step 4: Checking tracked files...${NC}"

TRACKED_SENSITIVE=0
if command -v git &> /dev/null; then
    # Check if any sensitive files are being tracked by git
    TRACKED=$(git ls-files 2>/dev/null | grep -E '\.(env|env\.local|env\.prod)$|security-check-report\.json|security-checks\.log|admin_.*\.json' || true)
    
    if [ -n "$TRACKED" ]; then
        echo -e "   ${RED}🔴 WARNING: Sensitive files tracked by git:${NC}"
        echo "$TRACKED" | while read -r file; do
            echo -e "   ${RED}   - $file${NC}"
            ((TRACKED_SENSITIVE++))
        done
        echo ""
        echo -e "   ${YELLOW}Run: git rm --cached <file> to untrack${NC}"
    else
        echo -e "   ${GREEN}✅ No sensitive files tracked by git${NC}"
    fi
else
    echo -e "   ${GRAY}ℹ️  Git not available${NC}"
fi

# Step 5: Clean build artifacts
echo ""
echo -e "${YELLOW}🔍 Step 5: Cleaning build artifacts...${NC}"

ARTIFACT_DIRS=("dist" ".vite" "test-results" "playwright-report" "coverage" ".wrangler")
CLEANED=0

for dir in "${ARTIFACT_DIRS[@]}"; do
    if [ -d "$dir" ]; then
        rm -rf "$dir"
        echo -e "   ${GRAY}🗑️  Removed $dir${NC}"
        ((CLEANED++))
    fi
done

if [ $CLEANED -gt 0 ]; then
    echo -e "   ${GREEN}✅ Cleaned $CLEANED artifact director(ies)${NC}"
else
    echo -e "   ${GREEN}✅ No artifacts to clean${NC}"
fi

# Summary
echo ""
echo "========================================"
echo -e "${CYAN}📊 SECURITY CHECK SUMMARY${NC}"
echo "========================================"

# Count critical issues only (staged sensitive files + secrets in staged files + tracked sensitive files)
CRITICAL_ISSUES=$((STAGED_SENSITIVE + FOUND_SECRETS + TRACKED_SENSITIVE))

if [ $CRITICAL_ISSUES -eq 0 ]; then
    echo ""
    echo -e "${GREEN}✅ ALL SECURITY CHECKS PASSED!${NC}"
    echo -e "${GREEN}   Safe to commit/push to GitHub${NC}"
    echo ""
    
    # Info about files in workspace (not blocking)
    WORKSPACE_INFO=0
    if [ -f ".env" ] || [ -f ".env.local" ]; then
        echo -e "${GRAY}ℹ️  Note: .env files exist in workspace (OK - they're gitignored)${NC}"
        ((WORKSPACE_INFO++))
    fi
    if [ -f "security-check-report.json" ] || [ -f "security-checks.log" ]; then
        echo -e "${GRAY}ℹ️  Note: Security report files exist (OK - they're gitignored)${NC}"
        ((WORKSPACE_INFO++))
    fi
    [ $WORKSPACE_INFO -gt 0 ] && echo ""
else
    echo ""
    echo -e "${RED}🔴 FOUND $CRITICAL_ISSUES CRITICAL ISSUE(S)${NC}"
    echo ""
    [ $STAGED_SENSITIVE -gt 0 ] && echo -e "   • $STAGED_SENSITIVE sensitive file(s) staged for commit"
    [ $FOUND_SECRETS -gt 0 ] && echo -e "   • $FOUND_SECRETS secret pattern(s) in staged files"
    [ $TRACKED_SENSITIVE -gt 0 ] && echo -e "   • $TRACKED_SENSITIVE sensitive file(s) tracked by git"
    echo ""
    echo -e "${RED}🚫 COMMIT/PUSH BLOCKED until issues are resolved!${NC}"
    echo ""
    echo -e "${CYAN}📚 How to fix:${NC}"
    [ $STAGED_SENSITIVE -gt 0 ] && echo "   • Run: git reset HEAD <file> to unstage"
    [ $TRACKED_SENSITIVE -gt 0 ] && echo "   • Run: git rm --cached <file> to untrack"
    [ $FOUND_SECRETS -gt 0 ] && echo "   • Remove hardcoded secrets from code"
    echo ""
fi

exit $CRITICAL_ISSUES

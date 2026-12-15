#!/bin/bash

# Automated Security Scan Script
# Runs SAST, dependency scanning, and reports findings

set -e

echo "========================================="
echo "🔒 BugTrackPro Security Scan"
echo "========================================="
echo ""

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Create reports directory
mkdir -p security-reports

# 1. NPM Audit
echo "📦 Running NPM Audit..."
if npm audit --production --audit-level=moderate > security-reports/npm-audit.txt 2>&1; then
    echo -e "${GREEN}✓ No vulnerabilities found in dependencies${NC}"
else
    echo -e "${YELLOW}⚠ Vulnerabilities found in dependencies. Check security-reports/npm-audit.txt${NC}"
fi
echo ""

# 2. Snyk Test (if Snyk token is available)
if [ ! -z "$SNYK_TOKEN" ]; then
    echo "🐛 Running Snyk Scan..."
    if npx snyk test --severity-threshold=high > security-reports/snyk-report.txt 2>&1; then
        echo -e "${GREEN}✓ No high/critical vulnerabilities found (Snyk)${NC}"
    else
        echo -e "${YELLOW}⚠ Vulnerabilities found. Check security-reports/snyk-report.txt${NC}"
    fi
    echo ""
else
    echo -e "${YELLOW}⚠ Skipping Snyk scan (SNYK_TOKEN not set)${NC}"
    echo ""
fi

# 3. ESLint Security Plugin
echo "🔍 Running ESLint Security Scan..."
if npm run lint:security > security-reports/eslint-security.txt 2>&1; then
    echo -e "${GREEN}✓ No security issues found in code${NC}"
else
    echo -e "${YELLOW}⚠ Security issues found. Check security-reports/eslint-security.txt${NC}"
fi
echo ""

# 4. Detect secrets in code
echo "🔐 Scanning for exposed secrets..."
if command -v gitleaks &> /dev/null; then
    if gitleaks detect --no-git --source . --report-path security-reports/gitleaks-report.json > /dev/null 2>&1; then
        echo -e "${GREEN}✓ No secrets detected${NC}"
    else
        echo -e "${RED}❌ CRITICAL: Secrets detected in code!${NC}"
        cat security-reports/gitleaks-report.json
    fi
else
    echo -e "${YELLOW}⚠ gitleaks not installed. Skipping secret scan${NC}"
fi
echo ""

# 5. Check for outdated dependencies
echo "📊 Checking for outdated dependencies..."
npm outdated > security-reports/outdated-deps.txt 2>&1 || true
if [ -s security-reports/outdated-deps.txt ]; then
    echo -e "${YELLOW}⚠ Outdated dependencies found. Check security-reports/outdated-deps.txt${NC}"
else
    echo -e "${GREEN}✓ All dependencies up to date${NC}"
fi
echo ""

# 6. License compliance check
echo "📜 Checking license compliance..."
if npx license-checker --summary --onlyAllow "MIT;Apache-2.0;BSD-2-Clause;BSD-3-Clause;ISC;0BSD" > security-reports/license-report.txt 2>&1; then
    echo -e "${GREEN}✓ All licenses compliant${NC}"
else
    echo -e "${YELLOW}⚠ License issues found. Check security-reports/license-report.txt${NC}"
fi
echo ""

# 7. TypeScript type checking
echo "🔧 Running TypeScript type checking..."
if npm run check > security-reports/typescript-check.txt 2>&1; then
    echo -e "${GREEN}✓ No type errors${NC}"
else
    echo -e "${YELLOW}⚠ Type errors found. Check security-reports/typescript-check.txt${NC}"
fi
echo ""

# 8. Security headers check (if server is running)
echo "🌐 Checking security headers..."
if curl -s -I http://localhost:5000 > /dev/null 2>&1; then
    HEADERS=$(curl -s -I http://localhost:5000)
    
    # Check for security headers
    if echo "$HEADERS" | grep -q "X-Frame-Options"; then
        echo -e "${GREEN}✓ X-Frame-Options header present${NC}"
    else
        echo -e "${YELLOW}⚠ X-Frame-Options header missing${NC}"
    fi
    
    if echo "$HEADERS" | grep -q "X-Content-Type-Options"; then
        echo -e "${GREEN}✓ X-Content-Type-Options header present${NC}"
    else
        echo -e "${YELLOW}⚠ X-Content-Type-Options header missing${NC}"
    fi
    
    if echo "$HEADERS" | grep -q "Strict-Transport-Security"; then
        echo -e "${GREEN}✓ HSTS header present${NC}"
    else
        echo -e "${YELLOW}⚠ HSTS header missing${NC}"
    fi
else
    echo -e "${YELLOW}⚠ Server not running. Skipping header check${NC}"
fi
echo ""

# 9. Generate summary report
echo "📄 Generating summary report..."
cat > security-reports/SUMMARY.md << EOF
# Security Scan Summary

**Date:** $(date)
**Scan Duration:** $SECONDS seconds

## Results

### NPM Audit
$(cat security-reports/npm-audit.txt | tail -n 20)

### ESLint Security
$(cat security-reports/eslint-security.txt | tail -n 20)

### Outdated Dependencies
$(cat security-reports/outdated-deps.txt | head -n 30)

### License Compliance
$(cat security-reports/license-report.txt | tail -n 10)

## Recommendations

1. Review and update outdated dependencies
2. Fix any high/critical vulnerabilities immediately
3. Ensure all security headers are configured
4. Run DAST scan on staging environment

## Next Steps

- [ ] Review security reports
- [ ] Create GitHub issues for vulnerabilities
- [ ] Update dependencies
- [ ] Re-run scan after fixes
EOF

echo -e "${GREEN}✓ Summary report generated: security-reports/SUMMARY.md${NC}"
echo ""

# Final summary
echo "========================================="
echo "🏁 Security Scan Complete"
echo "========================================="
echo ""
echo "Reports saved to: ./security-reports/"
echo ""
echo "Review files:"
echo "  - npm-audit.txt"
echo "  - eslint-security.txt"
echo "  - outdated-deps.txt"
echo "  - license-report.txt"
echo "  - SUMMARY.md"
echo ""

# Check if any critical issues found
CRITICAL_ISSUES=0
if grep -q "critical" security-reports/npm-audit.txt 2>/dev/null; then
    CRITICAL_ISSUES=1
fi

if [ $CRITICAL_ISSUES -eq 1 ]; then
    echo -e "${RED}❌ CRITICAL VULNERABILITIES FOUND${NC}"
    echo "Action required: Fix critical vulnerabilities immediately"
    exit 1
else
    echo -e "${GREEN}✅ No critical vulnerabilities found${NC}"
    exit 0
fi

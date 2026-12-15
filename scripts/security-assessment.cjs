#!/usr/bin/env node

/**
 * Security Assessment Script
 * Runs automated security checks for TrackWISE application
 * Includes npm audit, dependency scanning, and basic security validation
 */

const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

class SecurityAssessor {
  constructor() {
    this.results = {
      timestamp: new Date().toISOString(),
      checks: [],
      vulnerabilities: [],
      recommendations: []
    };
  }

  log(message, type = 'info') {
    const timestamp = new Date().toISOString();
    console.log(`[${timestamp}] [${type.toUpperCase()}] ${message}`);
  }

  runCommand(command, description) {
    try {
      this.log(`Running: ${description}`);
      const result = execSync(command, { encoding: 'utf8', stdio: 'pipe' });
      this.results.checks.push({
        name: description,
        status: 'passed',
        output: result.trim()
      });
      return result;
    } catch (error) {
      this.results.checks.push({
        name: description,
        status: 'failed',
        error: error.message,
        output: error.stdout || ''
      });
      this.log(`Failed: ${description} - ${error.message}`, 'error');
      return null;
    }
  }

  checkNPMAudit() {
    this.log('Checking npm audit...');
    const result = this.runCommand('npm audit --audit-level=moderate', 'NPM Security Audit');

    if (result) {
      // Parse audit results
      const lines = result.split('\n');
      const vulnCount = lines.filter(line => line.includes('vulnerability found') || line.includes('vulnerabilities found')).length;

      if (vulnCount > 0) {
        this.results.vulnerabilities.push({
          type: 'npm-audit',
          severity: 'moderate',
          description: `Found ${vulnCount} npm vulnerabilities`,
          details: result
        });
        this.results.recommendations.push('Run "npm audit fix" to fix vulnerabilities');
      }
    }
  }

  checkOutdatedPackages() {
    this.log('Checking for outdated packages...');
    const result = this.runCommand('npm outdated', 'Check Outdated Packages');

    if (result && result.trim()) {
      this.results.recommendations.push('Update outdated packages: npm update');
      this.results.recommendations.push('Consider major version updates carefully for breaking changes');
    }
  }

  checkEnvironmentVariables() {
    this.log('Checking environment variables...');

    const requiredEnvVars = [
      'JWT_SECRET',
      'SUPABASE_URL',
      'SUPABASE_ANON_KEY',
      'SUPABASE_SERVICE_ROLE_KEY',
      'NODE_ENV'
    ];

    const missing = [];
    const weak = [];

    requiredEnvVars.forEach(varName => {
      const value = process.env[varName];
      if (!value) {
        missing.push(varName);
      } else if (varName === 'JWT_SECRET' && value.length < 32) {
        weak.push(`${varName} (too short, should be at least 32 characters)`);
      }
    });

    if (missing.length > 0) {
      this.results.vulnerabilities.push({
        type: 'environment',
        severity: 'high',
        description: `Missing required environment variables: ${missing.join(', ')}`,
        details: 'These variables are required for secure operation'
      });
    }

    if (weak.length > 0) {
      this.results.vulnerabilities.push({
        type: 'environment',
        severity: 'medium',
        description: `Weak environment variables: ${weak.join(', ')}`,
        details: 'Improve security by strengthening these values'
      });
    }
  }

  checkFilePermissions() {
    this.log('Checking file permissions...');

    const sensitiveFiles = [
      '.env',
      '.env.local',
      '.env.production',
      'server/jwt.ts',
      'server/config/database.ts'
    ];

    const issues = [];

    sensitiveFiles.forEach(file => {
      const filePath = path.join(process.cwd(), file);
      if (fs.existsSync(filePath)) {
        try {
          const stats = fs.statSync(filePath);
          const mode = stats.mode.toString(8);

          // Check if file is world-readable (last digit > 4)
          if (mode.slice(-1) > '4') {
            issues.push(`${file} is world-readable (permissions: ${mode})`);
          }
        } catch (error) {
          issues.push(`${file} - cannot check permissions: ${error.message}`);
        }
      }
    });

    if (issues.length > 0) {
      this.results.vulnerabilities.push({
        type: 'file-permissions',
        severity: 'medium',
        description: 'Sensitive files have overly permissive permissions',
        details: issues.join('; ')
      });
      this.results.recommendations.push('Restrict permissions on sensitive files: chmod 600 <file>');
    }
  }

  checkDependencies() {
    this.log('Checking for known vulnerable dependencies...');

    try {
      const packageJson = JSON.parse(fs.readFileSync('package.json', 'utf8'));
      const dependencies = { ...packageJson.dependencies, ...packageJson.devDependencies };

      // Check for known problematic packages
      const problematicPackages = {
        'csurf': 'Use custom CSRF implementation instead',
        'helmet': 'Consider updating to latest version or custom security headers',
        'express-rate-limit': 'Monitor for updates, consider custom implementation'
      };

      const found = Object.keys(dependencies).filter(dep => problematicPackages[dep]);

      if (found.length > 0) {
        this.results.recommendations.push(`Review these packages: ${found.join(', ')}`);
        found.forEach(pkg => {
          this.results.recommendations.push(`${pkg}: ${problematicPackages[pkg]}`);
        });
      }
    } catch (error) {
      this.log(`Cannot check package.json: ${error.message}`, 'error');
    }
  }

  generateReport() {
    const report = {
      summary: {
        totalChecks: this.results.checks.length,
        passedChecks: this.results.checks.filter(c => c.status === 'passed').length,
        failedChecks: this.results.checks.filter(c => c.status === 'failed').length,
        vulnerabilities: this.results.vulnerabilities.length,
        recommendations: this.results.recommendations.length
      },
      ...this.results
    };

    // Save report to file
    const reportPath = path.join(process.cwd(), 'security-assessment-report.json');
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));

    this.log(`Security assessment report saved to: ${reportPath}`);

    // Print summary
    console.log('\n=== SECURITY ASSESSMENT SUMMARY ===');
    console.log(`Total Checks: ${report.summary.totalChecks}`);
    console.log(`Passed: ${report.summary.passedChecks}`);
    console.log(`Failed: ${report.summary.failedChecks}`);
    console.log(`Vulnerabilities Found: ${report.summary.vulnerabilities}`);
    console.log(`Recommendations: ${report.summary.recommendations}`);

    if (report.summary.vulnerabilities > 0) {
      console.log('\n=== VULNERABILITIES ===');
      report.vulnerabilities.forEach((vuln, index) => {
        console.log(`${index + 1}. [${vuln.severity.toUpperCase()}] ${vuln.description}`);
      });
    }

    if (report.summary.recommendations > 0) {
      console.log('\n=== RECOMMENDATIONS ===');
      report.recommendations.forEach((rec, index) => {
        console.log(`${index + 1}. ${rec}`);
      });
    }

    return report;
  }

  async run() {
    this.log('Starting security assessment...');

    this.checkNPMAudit();
    this.checkOutdatedPackages();
    this.checkEnvironmentVariables();
    this.checkFilePermissions();
    this.checkDependencies();

    return this.generateReport();
  }
}

// Run assessment if called directly
if (require.main === module) {
  const assessor = new SecurityAssessor();
  assessor.run().catch(error => {
    console.error('Security assessment failed:', error);
    process.exit(1);
  });
}

module.exports = SecurityAssessor;
#!/usr/bin/env node

/**
 * Automated Security Checks
 * Runs periodic security validation checks
 * Designed to be run as a cron job or scheduled task
 */

const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// Load environment variables from .env files
require('dotenv').config({ path: path.join(process.cwd(), '.env') });
require('dotenv').config({
  path: path.join(process.cwd(), '.env.local'),
  override: true,
});

class AutomatedSecurityChecks {
  constructor() {
    this.checks = [];
    this.alerts = [];
    this.logFile = path.join(process.cwd(), 'security-checks.log');
  }

  log(message, level = 'INFO') {
    const timestamp = new Date().toISOString();
    const logEntry = `[${timestamp}] [${level}] ${message}\n`;

    console.log(logEntry.trim());
    fs.appendFileSync(this.logFile, logEntry);
  }

  alert(message, severity = 'WARNING') {
    this.alerts.push({
      message,
      severity,
      timestamp: new Date().toISOString(),
    });
    this.log(`ALERT: ${message}`, severity);
  }

  runCommand(command, description) {
    try {
      const result = execSync(command, {
        encoding: 'utf8',
        stdio: 'pipe',
        timeout: 30000,
      });
      this.checks.push({ description, status: 'PASS', output: result.trim() });
      return result.trim();
    } catch (error) {
      this.checks.push({
        description,
        status: 'FAIL',
        error: error.message,
        output: error.stdout || '',
      });
      return null;
    }
  }

  checkEnvironmentSecurity() {
    this.log('Checking environment security...');

    // Check for exposed secrets
    const envFiles = ['.env', '.env.local', '.env.production'];
    envFiles.forEach((file) => {
      if (fs.existsSync(file)) {
        const content = fs.readFileSync(file, 'utf8');
        const lines = content.split('\n');

        lines.forEach((line, index) => {
          if (
            line.includes('SECRET') ||
            line.includes('KEY') ||
            line.includes('PASSWORD')
          ) {
            const parts = line.split('=');
            if (parts.length > 1 && parts[1].trim().length < 32) {
              this.alert(
                `Weak secret detected in ${file} line ${index + 1}`,
                'HIGH'
              );
            }
          }
        });
      }
    });

    // Check JWT secret strength
    if (process.env.JWT_ACCESS_SECRET && process.env.JWT_REFRESH_SECRET) {
      if (process.env.JWT_ACCESS_SECRET.length < 32) {
        this.alert(
          'JWT_ACCESS_SECRET is too short (should be at least 32 characters)',
          'HIGH'
        );
      }
      if (process.env.JWT_REFRESH_SECRET.length < 32) {
        this.alert(
          'JWT_REFRESH_SECRET is too short (should be at least 32 characters)',
          'HIGH'
        );
      }
    } else {
      this.alert(
        'JWT_ACCESS_SECRET and/or JWT_REFRESH_SECRET environment variables not set',
        'CRITICAL'
      );
    }
  }

  checkFilePermissions() {
    this.log('Checking file permissions...');

    // Skip permission checks on Windows as it uses ACLs, not Unix permissions
    const isWindows = process.platform === 'win32';
    if (isWindows) {
      this.log(
        'Skipping file permission checks on Windows (uses ACLs instead of Unix permissions)'
      );
      return;
    }

    const sensitiveFiles = [
      '.env',
      '.env.local',
      '.env.production',
      'server/jwt.ts',
      'server/config/database.ts',
      'security-checks.log',
    ];

    sensitiveFiles.forEach((file) => {
      const filePath = path.join(process.cwd(), file);
      if (fs.existsSync(filePath)) {
        try {
          const stats = fs.statSync(filePath);
          const mode = stats.mode.toString(8);

          // Check if world-readable
          if (mode.slice(-1) > '4') {
            this.alert(
              `File ${file} is world-readable (permissions: ${mode})`,
              'MEDIUM'
            );
          }
        } catch (error) {
          this.alert(
            `Cannot check permissions for ${file}: ${error.message}`,
            'LOW'
          );
        }
      }
    });
  }

  checkDependencies() {
    this.log('Checking dependencies...');

    // Check for vulnerabilities
    const auditResult = this.runCommand('npm audit --json', 'NPM Audit');
    if (auditResult) {
      try {
        const audit = JSON.parse(auditResult);
        if (audit.metadata && audit.metadata.vulnerabilities) {
          const vuln = audit.metadata.vulnerabilities;
          const total = vuln.critical + vuln.high + vuln.moderate + vuln.low;

          if (total > 0) {
            this.alert(
              `Found ${total} vulnerable dependencies (${vuln.critical} critical, ${vuln.high} high)`,
              'HIGH'
            );
          }
        }
      } catch (error) {
        this.log(`Failed to parse npm audit output: ${error.message}`, 'ERROR');
      }
    }

    // Check for outdated packages
    const outdatedResult = this.runCommand(
      'npm outdated --json',
      'Check Outdated'
    );
    if (outdatedResult) {
      try {
        const outdated = JSON.parse(outdatedResult);
        const count = Object.keys(outdated).length;
        if (count > 0) {
          this.alert(`${count} packages are outdated`, 'LOW');
        }
      } catch (error) {
        this.log(
          `Failed to parse npm outdated output: ${error.message}`,
          'ERROR'
        );
      }
    }
  }

  checkSecurityLogs() {
    this.log('Checking security logs...');

    const logFiles = [
      'security-checks.log',
      'server/logs/security.log',
      'server/logs/app.log',
    ];

    logFiles.forEach((logFile) => {
      const logPath = path.join(process.cwd(), logFile);
      if (fs.existsSync(logPath)) {
        try {
          const stats = fs.statSync(logPath);
          const hoursSinceModified =
            (Date.now() - stats.mtime.getTime()) / (1000 * 60 * 60);

          if (hoursSinceModified > 24) {
            this.alert(
              `Security log ${logFile} not updated in ${Math.round(
                hoursSinceModified
              )} hours`,
              'MEDIUM'
            );
          }

          // Check log file size (warn if > 100MB)
          const sizeMB = stats.size / (1024 * 1024);
          if (sizeMB > 100) {
            this.alert(
              `Security log ${logFile} is very large (${sizeMB.toFixed(1)}MB)`,
              'LOW'
            );
          }
        } catch (error) {
          this.alert(
            `Cannot check log file ${logFile}: ${error.message}`,
            'LOW'
          );
        }
      } else {
        this.alert(`Security log file ${logFile} does not exist`, 'MEDIUM');
      }
    });
  }

  checkDatabaseSecurity() {
    this.log('Checking database security...');

    // This would require database connection
    // For now, just check if database config exists and looks secure
    const dbConfigFiles = ['drizzle.config.ts', 'server/config/database.ts'];

    dbConfigFiles.forEach((file) => {
      const filePath = path.join(process.cwd(), file);
      if (fs.existsSync(filePath)) {
        const content = fs.readFileSync(filePath, 'utf8');

        // Check for hardcoded credentials (basic check)
        if (content.includes('password:') && !content.includes('process.env')) {
          this.alert(
            `Potential hardcoded database password in ${file}`,
            'HIGH'
          );
        }
      }
    });
  }

  checkRateLimiting() {
    this.log('Checking rate limiting configuration...');

    // Check if rate limiting is configured
    const rateLimitConfig = {
      window: process.env.LOGIN_RATE_LIMIT_WINDOW_MS || '900000',
      max: process.env.LOGIN_RATE_LIMIT_MAX || '5',
    };

    const windowHours = parseInt(rateLimitConfig.window) / (1000 * 60 * 60);

    if (windowHours < 1) {
      this.alert(
        'Rate limiting window is too short (should be at least 1 hour)',
        'MEDIUM'
      );
    }

    if (parseInt(rateLimitConfig.max) > 10) {
      this.alert(
        'Rate limiting max attempts is too high (should be <= 10)',
        'LOW'
      );
    }
  }

  generateReport() {
    const report = {
      timestamp: new Date().toISOString(),
      summary: {
        totalChecks: this.checks.length,
        passedChecks: this.checks.filter((c) => c.status === 'PASS').length,
        failedChecks: this.checks.filter((c) => c.status === 'FAIL').length,
        alerts: this.alerts.length,
      },
      checks: this.checks,
      alerts: this.alerts,
    };

    // Save detailed report
    const reportPath = path.join(process.cwd(), 'security-check-report.json');
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));

    // Print summary
    console.log('\n=== AUTOMATED SECURITY CHECK SUMMARY ===');
    console.log(`Checks Run: ${report.summary.totalChecks}`);
    console.log(`Passed: ${report.summary.passedChecks}`);
    console.log(`Failed: ${report.summary.failedChecks}`);
    console.log(`Alerts: ${report.summary.alerts}`);

    if (report.alerts.length > 0) {
      console.log('\n=== ALERTS ===');
      report.alerts.forEach((alert, index) => {
        console.log(`${index + 1}. [${alert.severity}] ${alert.message}`);
      });
    }

    return report;
  }

  async run() {
    this.log('Starting automated security checks...');

    try {
      this.checkEnvironmentSecurity();
      this.checkFilePermissions();
      this.checkDependencies();
      this.checkSecurityLogs();
      this.checkDatabaseSecurity();
      this.checkRateLimiting();

      const report = this.generateReport();

      // Exit with error code if there are high/critical alerts
      const criticalAlerts = this.alerts.filter(
        (a) => a.severity === 'CRITICAL'
      ).length;
      const highAlerts = this.alerts.filter(
        (a) => a.severity === 'HIGH'
      ).length;

      if (criticalAlerts > 0 || highAlerts > 0) {
        this.log(
          `Security check completed with ${criticalAlerts} critical and ${highAlerts} high alerts`,
          'WARNING'
        );
        process.exit(1);
      } else {
        this.log('Security check completed successfully', 'INFO');
      }

      return report;
    } catch (error) {
      this.log(`Security check failed: ${error.message}`, 'ERROR');
      process.exit(1);
    }
  }
}

// Run checks if called directly
if (require.main === module) {
  const checker = new AutomatedSecurityChecks();
  checker.run().catch((error) => {
    console.error('Automated security checks failed:', error);
    process.exit(1);
  });
}

module.exports = AutomatedSecurityChecks;

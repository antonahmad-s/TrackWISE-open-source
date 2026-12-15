/**
 * End-to-End Authentication Flow Tests
 * Tests complete user journeys using Playwright
 */

import { test, expect, Page } from '@playwright/test';

test.describe('Authentication E2E Flow', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
  });

  test('should complete full registration and login flow', async ({ page }) => {
    // 1. Navigate to registration page
    await page.click('text=Register');
    await expect(page).toHaveURL(/.*register/);

    // 2. Fill registration form
    const timestamp = Date.now();
    await page.fill('[name="username"]', `testuser_${timestamp}`);
    await page.fill('[name="email"]', `test_${timestamp}@example.com`);
    await page.fill('[name="password"]', 'SecurePass123!');
    await page.fill('[name="confirmPassword"]', 'SecurePass123!');
    await page.fill('[name="fullName"]', 'Test User');

    // 3. Submit registration
    await page.click('button[type="submit"]');

    // 4. Should redirect to login page
    await expect(page).toHaveURL(/.*login/);
    await expect(page.locator('text=Registration successful')).toBeVisible();

    // 5. Login with new credentials
    await page.fill('[name="username"]', `testuser_${timestamp}`);
    await page.fill('[name="password"]', 'SecurePass123!');
    await page.click('button[type="submit"]');

    // 6. Should be logged in and see dashboard
    await expect(page).toHaveURL(/.*dashboard/);
    await expect(page.locator('text=Welcome')).toBeVisible();
  });

  test('should show validation errors for weak password', async ({ page }) => {
    await page.click('text=Register');

    await page.fill('[name="username"]', 'testuser');
    await page.fill('[name="email"]', 'test@example.com');
    await page.fill('[name="password"]', '123'); // Weak password
    await page.fill('[name="confirmPassword"]', '123');

    await page.click('button[type="submit"]');

    // Should show error message
    await expect(
      page.locator('text=/password.*weak|password.*strong/i')
    ).toBeVisible();
  });

  test('should maintain session after page refresh', async ({ page }) => {
    // Login
    await page.goto('/login');
    await page.fill('[name="username"]', 'testuser');
    await page.fill('[name="password"]', 'Test123!@#');
    await page.click('button[type="submit"]');

    await expect(page).toHaveURL(/.*dashboard/);

    // Refresh page
    await page.reload();

    // Should still be logged in
    await expect(page).toHaveURL(/.*dashboard/);
    await expect(page.locator('text=Welcome')).toBeVisible();
  });

  test('should logout successfully', async ({ page }) => {
    // Login first
    await page.goto('/login');
    await page.fill('[name="username"]', 'testuser');
    await page.fill('[name="password"]', 'Test123!@#');
    await page.click('button[type="submit"]');

    // Logout
    await page.click('[aria-label="User menu"]');
    await page.click('text=Logout');

    // Should redirect to login page
    await expect(page).toHaveURL(/.*login/);

    // Try to access protected page
    await page.goto('/dashboard');

    // Should be redirected to login
    await expect(page).toHaveURL(/.*login/);
  });

  test('should handle token expiry gracefully', async ({ page }) => {
    // This would require mocking token expiry or waiting 15 minutes
    // For demo purposes, we'll simulate expired token by clearing storage

    await page.goto('/login');
    await page.fill('[name="username"]', 'testuser');
    await page.fill('[name="password"]', 'Test123!@#');
    await page.click('button[type="submit"]');

    await expect(page).toHaveURL(/.*dashboard/);

    // Simulate token expiry by clearing localStorage
    await page.evaluate(() => {
      localStorage.removeItem('accessToken');
    });

    // Try to access protected resource
    await page.click('text=Bugs');

    // Should show "session expired" message and redirect to login
    await expect(page.locator('text=/session.*expired/i')).toBeVisible();
    await expect(page).toHaveURL(/.*login/);
  });
});

test.describe('File Upload E2E Flow', () => {
  test.beforeEach(async ({ page }) => {
    // Login first
    await page.goto('/login');
    await page.fill('[name="username"]', 'testuser');
    await page.fill('[name="password"]', 'Test123!@#');
    await page.click('button[type="submit"]');
    await expect(page).toHaveURL(/.*dashboard/);
  });

  test('should upload profile photo successfully', async ({ page }) => {
    // Go to profile settings
    await page.click('[aria-label="User menu"]');
    await page.click('text=Profile Settings');

    // Upload photo
    const fileInput = page.locator('input[type="file"]');
    await fileInput.setInputFiles('tests/fixtures/profile-photo.jpg');

    await page.click('button:has-text("Upload Photo")');

    // Should show success message
    await expect(
      page.locator('text=Photo uploaded successfully')
    ).toBeVisible();

    // Should display new photo
    const profileImg = page.locator('img[alt="Profile photo"]');
    await expect(profileImg).toBeVisible();
  });

  test('should reject invalid file type', async ({ page }) => {
    await page.click('[aria-label="User menu"]');
    await page.click('text=Profile Settings');

    const fileInput = page.locator('input[type="file"]');
    await fileInput.setInputFiles('tests/fixtures/malware.exe');

    await page.click('button:has-text("Upload Photo")');

    // Should show error
    await expect(page.locator('text=/invalid.*file.*type/i')).toBeVisible();
  });

  test('should reject file too large', async ({ page }) => {
    // Create large file (>10MB)
    await page.click('[aria-label="User menu"]');
    await page.click('text=Profile Settings');

    const fileInput = page.locator('input[type="file"]');
    await fileInput.setInputFiles('tests/fixtures/large-file.jpg');

    await page.click('button:has-text("Upload Photo")');

    // Should show error
    await expect(page.locator('text=/file.*too.*large/i')).toBeVisible();
  });

  test('should display presigned URL for download', async ({
    page,
    context,
  }) => {
    // Upload a bug attachment
    await page.goto('/bugs/new');
    await page.fill('[name="title"]', 'Test Bug');
    await page.fill('[name="description"]', 'Test description');

    const fileInput = page.locator('input[type="file"][name="attachment"]');
    await fileInput.setInputFiles('tests/fixtures/screenshot.png');

    await page.click('button[type="submit"]');

    // View the bug
    await page.click('text=Test Bug');

    // Download attachment
    const downloadPromise = page.waitForEvent('download');
    await page.click('text=Download Attachment');
    const download = await downloadPromise;

    // Verify download URL is from S3 (if S3 enabled) or local
    const downloadUrl = download.url();
    expect(
      downloadUrl.includes('amazonaws.com') || downloadUrl.includes('localhost')
    ).toBeTruthy();
  });
});

test.describe('RBAC E2E Tests', () => {
  test('QA user should access bug creation', async ({ page }) => {
    // Login as QA
    await page.goto('/login');
    await page.fill('[name="username"]', 'qa_user');
    await page.fill('[name="password"]', 'QA123!@#');
    await page.click('button[type="submit"]');

    // Should be able to create bugs
    await page.goto('/bugs/new');
    await expect(page.locator('h1:has-text("Create Bug")')).toBeVisible();
  });

  test('Developer should not access user management', async ({ page }) => {
    // Login as Developer
    await page.goto('/login');
    await page.fill('[name="username"]', 'dev_user');
    await page.fill('[name="password"]', 'Dev123!@#');
    await page.click('button[type="submit"]');

    // Try to access user management
    await page.goto('/admin/users');

    // Should show 403 error or redirect
    await expect(
      page.locator('text=/403|forbidden|access.*denied/i')
    ).toBeVisible();
  });

  test('Admin should access all features', async ({ page }) => {
    // Login as Admin
    await page.goto('/login');
    await page.fill('[name="username"]', 'admin_user');
    await page.fill('[name="password"]', process.env.E2E_ADMIN_PASSWORD ?? '');
    await page.click('button[type="submit"]');

    // Should see admin menu
    await expect(page.locator('text=User Management')).toBeVisible();
    await expect(page.locator('text=System Settings')).toBeVisible();
    await expect(page.locator('text=Reports')).toBeVisible();
  });
});

test.describe('Mobile Responsive Tests', () => {
  test.use({ viewport: { width: 375, height: 667 } }); // iPhone SE

  test('should work on mobile device', async ({ page }) => {
    await page.goto('/login');

    // Should display mobile layout
    await expect(page.locator('.mobile-menu-button')).toBeVisible();

    // Login
    await page.fill('[name="username"]', 'testuser');
    await page.fill('[name="password"]', 'Test123!@#');
    await page.click('button[type="submit"]');

    // Should see mobile dashboard
    await expect(page).toHaveURL(/.*dashboard/);
  });

  test('should upload photo on mobile', async ({ page }) => {
    await page.goto('/login');
    await page.fill('[name="username"]', 'testuser');
    await page.fill('[name="password"]', 'Test123!@#');
    await page.click('button[type="submit"]');

    // Open mobile menu
    await page.click('.mobile-menu-button');
    await page.click('text=Profile');

    // Upload photo
    const fileInput = page.locator('input[type="file"]');
    await fileInput.setInputFiles('tests/fixtures/profile-photo.jpg');
    await page.click('button:has-text("Upload")');

    await expect(page.locator('text=/success/i')).toBeVisible();
  });
});

test.describe('Security Attack Tests', () => {
  test('should prevent XSS in bug title', async ({ page }) => {
    await page.goto('/login');
    await page.fill('[name="username"]', 'testuser');
    await page.fill('[name="password"]', 'Test123!@#');
    await page.click('button[type="submit"]');

    await page.goto('/bugs/new');
    await page.fill('[name="title"]', '<script>alert("XSS")</script>');
    await page.fill('[name="description"]', 'Test');
    await page.click('button[type="submit"]');

    // Navigate to bug list
    await page.goto('/bugs');

    // Script should not execute (text should be escaped)
    const title = await page.locator('text=<script>').textContent();
    expect(title).toContain('<script>'); // Should show as text, not execute
  });

  test('should prevent CSRF attacks', async ({ page, context }) => {
    // Login to get session
    await page.goto('/login');
    await page.fill('[name="username"]', 'testuser');
    await page.fill('[name="password"]', 'Test123!@#');
    await page.click('button[type="submit"]');

    // Try to perform action from different origin (would fail due to CORS)
    const response = await context.request.post(
      'http://localhost:5000/api/v2/bugs',
      {
        data: { title: 'CSRF Bug', description: 'Test' },
        headers: {
          Origin: 'http://malicious-site.com',
        },
      }
    );

    // Should reject due to CORS
    expect(response.status()).toBe(403);
  });
});

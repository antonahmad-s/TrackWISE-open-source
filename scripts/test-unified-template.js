#!/usr/bin/env node

/**
 * Test Unified Email Template
 * This script tests the unified email template functionality
 */

import { getUnifiedEmailTemplate } from './server/email.ts';

async function testUnifiedTemplate() {
  console.log('🧪 Testing Unified Email Template...\n');

  // Mock notification data
  const mockNotification = {
    type: 'bug_assigned',
    title: 'Bug Assigned: Login Issue',
    message:
      'You have been assigned to this bug. Please review and provide an update.',
    bugId: 123,
  };

  // Mock bug data
  const mockBugData = {
    title: 'Login Issue',
    description: 'Users cannot login with valid credentials',
    status: 'Open',
    priority: 'High',
    severity: 'Critical',
    assigned_to: 'John Doe',
    project_name: 'TrackWISE',
    created_at: '2025-10-30T10:00:00Z',
  };

  // Mock recipient
  const recipientName = 'Jane Smith';
  const bugNumber = 123;

  try {
    console.log('1. Testing template rendering...');
    const { subject, html, text } = await getUnifiedEmailTemplate(
      mockNotification,
      recipientName,
      bugNumber,
      mockBugData
    );

    console.log('✅ Template rendered successfully\n');

    console.log('2. Checking subject line...');
    console.log(`Subject: ${subject}`);
    if (subject.includes('TrackWISE') && subject.includes('Login Issue')) {
      console.log('✅ Subject contains expected variables\n');
    } else {
      console.log('❌ Subject missing expected variables\n');
    }

    console.log('3. Checking HTML content...');
    const htmlChecks = [
      { check: html.includes('Jane Smith'), label: 'Recipient name' },
      { check: html.includes('TrackWISE'), label: 'Project name' },
      { check: html.includes('Login Issue'), label: 'Bug title' },
      { check: html.includes('123'), label: 'Bug ID' },
      { check: html.includes('Open'), label: 'Bug status' },
      { check: html.includes('High'), label: 'Priority' },
      { check: html.includes('Critical'), label: 'Severity' },
      { check: html.includes('John Doe'), label: 'Assigned user' },
      { check: html.includes('2025'), label: 'Current year' },
    ];

    htmlChecks.forEach(({ check, label }) => {
      console.log(
        `${check ? '✅' : '❌'} ${label}: ${check ? 'Found' : 'Missing'}`
      );
    });

    console.log('\n4. Checking text content...');
    const textChecks = [
      { check: text.includes('Jane Smith'), label: 'Recipient name' },
      { check: text.includes('TrackWISE'), label: 'Project name' },
      { check: text.includes('Login Issue'), label: 'Bug title' },
      { check: text.includes('123'), label: 'Bug ID' },
    ];

    textChecks.forEach(({ check, label }) => {
      console.log(
        `${check ? '✅' : '❌'} ${label}: ${check ? 'Found' : 'Missing'}`
      );
    });

    console.log('\n5. Sample HTML output (first 500 chars):');
    console.log(html.substring(0, 500) + '...\n');

    console.log('6. Sample text output (first 300 chars):');
    console.log(text.substring(0, 300) + '...\n');

    console.log('🏁 Unified template test completed successfully!');
  } catch (error) {
    console.error('❌ Error during template test:', error.message);
    console.error(error);
  }
}

// Run the test
testUnifiedTemplate().catch(console.error);

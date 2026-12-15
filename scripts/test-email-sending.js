#!/usr/bin/env node

/**
 * Test Email Sending with Unified Template
 * This script tests actual email sending with the unified template
 */

import {
  sendEmailNotificationSmart,
  sendRawEmailSmart,
} from './server/email.ts';

async function testEmailSending() {
  console.log('🧪 Testing Email Sending with Unified Template...\n');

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

  // Test email address (use a test email service or your own)
  const testEmail = process.env.TEST_EMAIL || 'test@example.com';
  const recipientName = 'Test User';

  console.log(`1. Testing with recipient: ${testEmail}\n`);

  try {
    // Test 1: Send notification email with unified template
    console.log(
      '📧 Test 1: Sending notification email with unified template...'
    );
    const notificationSuccess = await sendEmailNotificationSmart(
      testEmail,
      recipientName,
      mockNotification,
      123,
      mockBugData
    );

    if (notificationSuccess) {
      console.log('✅ Notification email sent successfully');
    } else {
      console.log(
        '❌ Notification email failed (this is expected if email is not configured)'
      );
    }

    console.log('');

    // Test 2: Send raw email
    console.log('📧 Test 2: Sending raw test email...');
    const rawEmailSuccess = await sendRawEmailSmart({
      to: testEmail,
      subject: 'Test Email - Unified Template System',
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
          <h2 style="color: #2563eb;">Test Email - Unified Template System</h2>
          <p>Hello ${recipientName},</p>
          <p>This is a test email to verify the unified template system works.</p>
          <p>The system automatically chooses the best email provider:</p>
          <ul>
            <li>MailerSend API (if configured)</li>
            <li>SMTP (fallback)</li>
          </ul>
          <hr style="margin: 20px 0;">
          <p style="color: #6b7280; font-size: 12px;">
            Sent at ${new Date().toLocaleString()}
          </p>
        </div>
      `,
      text: `
Test Email - Unified Template System

Hello ${recipientName},

This is a test email to verify the unified template system works.

The system automatically chooses the best email provider:
- MailerSend API (if configured)
- SMTP (fallback)

Sent at ${new Date().toLocaleString()}
      `,
    });

    if (rawEmailSuccess) {
      console.log('✅ Raw test email sent successfully');
    } else {
      console.log(
        '❌ Raw test email failed (this is expected if email is not configured)'
      );
    }

    console.log('\n📋 Test Results Summary:');
    console.log(
      `Notification Email: ${
        notificationSuccess ? '✅ Sent' : '❌ Failed/Not configured'
      }`
    );
    console.log(
      `Raw Test Email: ${
        rawEmailSuccess ? '✅ Sent' : '❌ Failed/Not configured'
      }`
    );

    if (!notificationSuccess && !rawEmailSuccess) {
      console.log(
        '\n⚠️  No emails were sent. This is normal if email is not configured.'
      );
      console.log('To enable email sending:');
      console.log('1. Configure SMTP settings in .env.local');
      console.log('2. Or configure MailerSend API settings');
      console.log('3. Restart the server');
    } else {
      console.log(
        '\n✅ Email system is working! Check your inbox for test emails.'
      );
    }
  } catch (error) {
    console.error('❌ Error during email testing:', error.message);
    console.error(
      'This might be due to missing email configuration, which is normal.'
    );
  }

  console.log('\n🏁 Email sending test completed.');
}

// Run the test
testEmailSending().catch(console.error);

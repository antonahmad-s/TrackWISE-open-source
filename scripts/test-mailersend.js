#!/usr/bin/env node

/**
 * Test MailerSend API Integration
 * This script tests the MailerSend API email functionality
 */

const {
  sendMailerSendRawEmail,
  sendRawEmailSmart,
  validateMailerSendConfig,
} = require('./server/email.ts');

async function testMailerSendAPI() {
  console.log('🧪 Testing MailerSend API Integration...\n');

  // Check configuration
  console.log('1. Checking MailerSend configuration...');
  const isConfigured = validateMailerSendConfig();
  console.log(`   Configuration valid: ${isConfigured ? '✅' : '❌'}\n`);

  if (!isConfigured) {
    console.log(
      '❌ MailerSend API not configured. Please set the following environment variables:'
    );
    console.log('   - MAILERSEND_API_KEY');
    console.log('   - MAILERSEND_FROM_EMAIL');
    console.log('   - MAILERSEND_TEMPLATE_TEST_EMAIL (optional)');
    process.exit(1);
  }

  // Test email details
  const testEmail = process.argv[2] || process.env.TEST_EMAIL;
  if (!testEmail) {
    console.log(
      '❌ Please provide a test email address as argument or set TEST_EMAIL environment variable'
    );
    console.log('   Usage: node test-mailersend.js your-email@example.com');
    process.exit(1);
  }

  console.log(`2. Sending test email to: ${testEmail}`);

  try {
    // Test smart email function (MailerSend API preferred)
    const success = await sendRawEmailSmart({
      to: testEmail,
      subject: 'MailerSend API Test - TrackWise',
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
          <h2 style="color: #2563eb;">MailerSend API Test</h2>
          <p>Hello!</p>
          <p>This is a test email sent via MailerSend API integration.</p>
          <p>If you received this email, the MailerSend API integration is working correctly!</p>
          <hr style="margin: 20px 0; border: none; border-top: 1px solid #e5e7eb;">
          <p style="color: #6b7280; font-size: 12px;">
            Sent from TrackWise MailerSend API Test<br>
            Timestamp: ${new Date().toISOString()}
          </p>
        </div>
      `,
      text: `
MailerSend API Test - TrackWise

Hello!

This is a test email sent via MailerSend API integration.

If you received this email, the MailerSend API integration is working correctly!

Sent from TrackWise MailerSend API Test
Timestamp: ${new Date().toISOString()}
      `,
    });

    if (success) {
      console.log('✅ Test email sent successfully via MailerSend API!');
      console.log('   Check your inbox for the test email.');
    } else {
      console.log('❌ Failed to send test email.');
      console.log('   Check the server logs for more details.');
    }
  } catch (error) {
    console.error('❌ Error during test:', error.message);
  }

  console.log('\n🏁 MailerSend API test completed.');
}

// Run the test
testMailerSendAPI().catch(console.error);

import { sendRawEmailSmart } from './server/email.ts';

async function testEmail() {
  console.log('🧪 Testing email functionality...');

  try {
    const result = await sendRawEmailSmart({
      to: 'test@example.com',
      subject: 'Test Email from TrackWise',
      html: '<h1>Test Email</h1><p>This is a test email to verify MailerSend integration.</p>',
      text: 'Test Email - This is a test email to verify MailerSend integration.',
    });

    console.log('Email test result:', result ? '✅ SUCCESS' : '❌ FAILED');
  } catch (error) {
    console.error('Email test error:', error);
  }
}

testEmail();

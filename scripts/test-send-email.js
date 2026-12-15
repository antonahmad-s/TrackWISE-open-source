import 'dotenv/config';

async function testSendRawEmailSmart() {
  try {
    // Import the function we want to test
    const { sendRawEmailSmart } = await import('./server/email.ts');

    console.log('Testing sendRawEmailSmart function...');

    const result = await sendRawEmailSmart({
      to: 'test@example.com',
      subject: 'Test Email from BugTrackPro',
      html: '<h1>Test Email</h1><p>This is a test email to verify the email system works.</p>',
      text: 'Test Email\n\nThis is a test email to verify the email system works.',
    });

    console.log('sendRawEmailSmart result:', result);
  } catch (error) {
    console.error('Error testing sendRawEmailSmart:', error);
  }
}

testSendRawEmailSmart();

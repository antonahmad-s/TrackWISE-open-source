import 'dotenv/config';
import { sendMailerSendRawEmail } from './server/email.ts';

async function testMailerSendAPI() {
  console.log('🧪 Testing MailerSend API Integration...\n');

  console.log('1. Testing MailerSend API call...');

  try {
    // Test the raw email function directly with the fixed structure
    const result = await sendMailerSendRawEmail({
      to: 'test@example.com', // Should be a string, not an array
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
    });

    console.log('✅ Test email sent successfully via MailerSend API!');
    console.log('Response:', JSON.stringify(result, null, 2));
  } catch (error) {
    console.error('❌ Error during test:', error.message);
    console.error('Full error:', error);
  }

  console.log('\n🏁 MailerSend API test completed.');
}

// Run the test
testMailerSendAPI().catch(console.error);

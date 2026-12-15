import 'dotenv/config';

async function testMailerSendDirectly() {
  try {
    console.log('Testing MailerSend API directly...');

    const settings = {
      mailersend_api_key: process.env.MAILERSEND_API_KEY,
      mailersend_from_email: process.env.MAILERSEND_FROM_EMAIL,
      mailersend_from_name: process.env.MAILERSEND_FROM_NAME || 'TrackWise',
      mailersend_base_url:
        process.env.MAILERSEND_BASE_URL || 'https://api.mailersend.com/v1',
    };

    console.log('Settings check:');
    console.log('- API Key:', settings.mailersend_api_key ? 'SET' : 'MISSING');
    console.log(
      '- From Email:',
      settings.mailersend_from_email ? 'SET' : 'MISSING'
    );
    console.log('- From Name:', settings.mailersend_from_name);
    console.log('- Base URL:', settings.mailersend_base_url);

    if (!settings.mailersend_api_key || !settings.mailersend_from_email) {
      console.log('MailerSend not configured, skipping API test');
      return;
    }

    const requestBody = {
      from: {
        email: settings.mailersend_from_email,
        name: settings.mailersend_from_name,
      },
      to: [
        {
          email: 'test@example.com',
        },
      ],
      subject: 'Test Email from BugTrackPro',
      html: '<h1>Test Email</h1><p>This is a test email to verify the email system works.</p>',
      text: 'Test Email\n\nThis is a test email to verify the email system works.',
    };

    console.log(
      'Making API request to:',
      `${settings.mailersend_base_url}/email`
    );

    const response = await fetch(`${settings.mailersend_base_url}/email`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${settings.mailersend_api_key}`,
      },
      body: JSON.stringify(requestBody),
    });

    console.log('Response status:', response.status);
    console.log('Response ok:', response.ok);

    const responseText = await response.text();
    console.log('Response body:', responseText);

    if (response.ok) {
      console.log('✅ MailerSend API call successful');
    } else {
      console.log('❌ MailerSend API call failed');
    }
  } catch (error) {
    console.error('Error testing MailerSend:', error);
  }
}

async function testSmtpDirectly() {
  try {
    console.log('Testing SMTP directly...');

    const nodemailer = await import('nodemailer');

    const config = {
      host: process.env.SMTP_HOST,
      port: parseInt(process.env.SMTP_PORT || '587'),
      secure: process.env.SMTP_SECURE === 'true',
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
      from: process.env.EMAIL_FROM || process.env.SMTP_USER,
    };

    console.log('SMTP Config check:');
    console.log('- Host:', config.host);
    console.log('- Port:', config.port);
    console.log('- Secure:', config.secure);
    console.log('- User:', config.auth.user ? 'SET' : 'MISSING');
    console.log('- Pass:', config.auth.pass ? 'SET' : 'MISSING');
    console.log('- From:', config.from);

    if (
      !config.host ||
      !config.auth.user ||
      !config.auth.pass ||
      !config.from
    ) {
      console.log('SMTP not fully configured, skipping SMTP test');
      return;
    }

    const transporter = nodemailer.createTransport(config);

    console.log('Verifying SMTP connection...');
    const verification = await transporter.verify();
    console.log('SMTP verification result:', verification);

    if (verification) {
      console.log('✅ SMTP connection verified');

      // Try sending a test email
      console.log('Sending test email via SMTP...');
      const info = await transporter.sendMail({
        from: `"TrackWise" <${config.from}>`,
        to: 'test@example.com',
        subject: 'Test Email from BugTrackPro',
        html: '<h1>Test Email</h1><p>This is a test email to verify the email system works.</p>',
        text: 'Test Email\n\nThis is a test email to verify the email system works.',
      });

      console.log('✅ SMTP email sent successfully:', info.messageId);
    } else {
      console.log('❌ SMTP verification failed');
    }
  } catch (error) {
    console.error('Error testing SMTP:', error);
  }
}

async function main() {
  await testMailerSendDirectly();
  console.log('---');
  await testSmtpDirectly();
}

main();

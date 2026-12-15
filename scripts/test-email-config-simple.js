import 'dotenv/config';

async function getEmailProviderSettings() {
  try {
    // Simplified version without database
    const merged = {
      provider: 'smtp',
      smtp_host: process.env.SMTP_HOST || '',
      smtp_port: parseInt(process.env.SMTP_PORT || '587'),
      smtp_secure: process.env.SMTP_SECURE === 'true',
      smtp_user: process.env.SMTP_USER || '',
      smtp_pass: process.env.SMTP_PASS || '',
      mailersend_api_key: process.env.MAILERSEND_API_KEY || '',
      mailersend_base_url:
        process.env.MAILERSEND_BASE_URL || 'https://api.mailersend.com/v1',
      mailersend_from_email:
        process.env.MAILERSEND_FROM_EMAIL || process.env.EMAIL_FROM || '',
      mailersend_from_name: process.env.MAILERSEND_FROM_NAME || 'TrackWise',
      from_email: process.env.EMAIL_FROM || '',
      from_name: 'TrackWise',
    };

    console.log('📋 Settings:', {
      provider: merged.provider,
      smtp_host: merged.smtp_host ? '***' : 'empty',
      smtp_port: merged.smtp_port,
      smtp_user: merged.smtp_user ? '***' : 'empty',
      smtp_pass: merged.smtp_pass ? '***' : 'empty',
      mailersend_api_key: merged.mailersend_api_key ? '***' : 'empty',
      mailersend_from_email: merged.mailersend_from_email ? '***' : 'empty',
      from_email: merged.from_email ? '***' : 'empty',
    });

    return merged;
  } catch (error) {
    console.warn('Could not load email provider settings:', error);
    return {
      provider: 'smtp',
      smtp_host: process.env.SMTP_HOST || '',
      smtp_port: parseInt(process.env.SMTP_PORT || '587'),
      smtp_secure: process.env.SMTP_SECURE === 'true',
      smtp_user: process.env.SMTP_USER || '',
      smtp_pass: process.env.SMTP_PASS || '',
      mailersend_api_key: process.env.MAILERSEND_API_KEY || '',
      mailersend_base_url:
        process.env.MAILERSEND_BASE_URL || 'https://api.mailersend.com/v1',
      mailersend_from_email:
        process.env.MAILERSEND_FROM_EMAIL || process.env.EMAIL_FROM || '',
      mailersend_from_name: process.env.MAILERSEND_FROM_NAME || 'TrackWise',
      from_email: process.env.EMAIL_FROM || '',
      from_name: 'TrackWise',
    };
  }
}

async function getEmailConfigurationStatus() {
  console.log('🔍 Checking email configuration...');
  const settings = await getEmailProviderSettings();

  const missingMailerSend = [];
  if (!settings.mailersend_api_key) {
    missingMailerSend.push('MAILERSEND_API_KEY');
  }
  if (!settings.mailersend_from_email) {
    missingMailerSend.push('MAILERSEND_FROM_EMAIL');
  }

  const missingSmtp = [];
  if (!settings.smtp_host) {
    missingSmtp.push('SMTP_HOST');
  }
  if (!settings.smtp_user) {
    missingSmtp.push('SMTP_USER');
  }
  if (!settings.smtp_pass) {
    missingSmtp.push('SMTP_PASS');
  }
  if (!settings.from_email && !settings.smtp_user) {
    missingSmtp.push('EMAIL_FROM');
  }

  const mailerSendConfigured = missingMailerSend.length === 0;
  const smtpConfigured = missingSmtp.length === 0;

  const result = {
    configured: mailerSendConfigured || smtpConfigured,
    smtpConfigured,
    mailerSendConfigured,
    missingSmtp,
    missingMailerSend,
  };

  console.log('🔍 Result:', result);
  return result;
}

async function testEmailConfig() {
  try {
    console.log('Testing email configuration...');
    const status = await getEmailConfigurationStatus();
    console.log('Configuration status:', JSON.stringify(status, null, 2));
  } catch (error) {
    console.error('Error testing email config:', error);
  }
}

testEmailConfig();

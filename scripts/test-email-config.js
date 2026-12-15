import 'dotenv/config';
import { getEmailConfigurationStatus } from './server/email.ts';

async function testEmailConfig() {
  try {
    console.log('Testing email configuration...');
    const status = await getEmailConfigurationStatus();
    console.log('Configuration status:', status);
  } catch (error) {
    console.error('Error testing email config:', error);
  }
}

testEmailConfig();

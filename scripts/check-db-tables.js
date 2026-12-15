import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';

dotenv.config({ path: '.env.local' });

console.log('Environment variables loaded:');
console.log('SUPABASE_URL:', process.env.SUPABASE_URL ? 'SET' : 'NOT SET');
console.log(
  'SUPABASE_SERVICE_ROLE_KEY:',
  process.env.SUPABASE_SERVICE_ROLE_KEY ? 'SET' : 'NOT SET'
);

if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
  console.error(
    'Missing required environment variables. Please check your .env.local file.'
  );
  process.exit(1);
}

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

async function checkTables() {
  console.log('🔍 Checking database tables...\n');

  const tables = [
    'bug_parameters',
    'email_logs',
    'notification_logs',
    'email_provider_settings',
    'email_templates',
  ];

  for (const table of tables) {
    try {
      const { data, error } = await supabase.from(table).select('*').limit(1);
      if (error) {
        console.log(`❌ ${table}: MISSING or ERROR - ${error.message}`);
      } else {
        console.log(`✅ ${table}: EXISTS`);
      }
    } catch (err) {
      console.log(`❌ ${table}: ERROR - ${err.message}`);
    }
  }

  console.log('\n📊 Checking table contents...\n');

  // Check bug_parameters content
  try {
    const { data: params, error } = await supabase
      .from('bug_parameters')
      .select('*')
      .eq('is_active', true)
      .order('order', { ascending: true });

    if (error) {
      console.log(`❌ bug_parameters content: ERROR - ${error.message}`);
    } else {
      console.log(
        `✅ bug_parameters: ${params?.length || 0} active parameters`
      );
      if (params && params.length > 0) {
        console.log(
          '   Sample parameters:',
          params.slice(0, 3).map((p) => `${p.field} (${p.type})`)
        );
      }
    }
  } catch (err) {
    console.log(`❌ bug_parameters content: ERROR - ${err.message}`);
  }
}

checkTables().catch(console.error);

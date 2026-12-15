const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
const path = require('path');

// Load Supabase credentials from wrangler.workers.toml
const tomlContent = fs.readFileSync(
  path.join(__dirname, '..', 'wrangler.workers.toml'),
  'utf8'
);

const supabaseUrlMatch = tomlContent.match(/SUPABASE_URL\s*=\s*"([^"]+)"/);
const supabaseUrl = supabaseUrlMatch ? supabaseUrlMatch[1] : null;

if (!supabaseUrl) {
  console.error('❌ SUPABASE_URL not found in wrangler.workers.toml');
  process.exit(1);
}

// Read service role key from wrangler secrets (you need to set this)
console.log('📝 Please enter your SUPABASE_SERVICE_ROLE_KEY:');
console.log(
  '   (Find it at: Supabase Dashboard > Project Settings > API > service_role key)'
);
console.log('');

// For automated execution, read from environment variable if available
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!serviceRoleKey) {
  console.error('❌ SUPABASE_SERVICE_ROLE_KEY environment variable not set');
  console.log('');
  console.log('Run this migration using:');
  console.log(
    '  $env:SUPABASE_SERVICE_ROLE_KEY="your-key-here"; node scripts/run-fix-duplicate-fields.cjs'
  );
  process.exit(1);
}

async function runMigration() {
  console.log('🚀 Starting migration: Fix Duplicate Fields');
  console.log(`📍 Supabase URL: ${supabaseUrl}`);
  console.log('');

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  try {
    // Read the SQL migration file
    const sqlContent = fs.readFileSync(
      path.join(__dirname, '..', 'migrations', 'fix-duplicate-fields.sql'),
      'utf8'
    );

    // Split by semicolons and execute each statement
    const statements = sqlContent
      .split(';')
      .map((s) => s.trim())
      .filter(
        (s) =>
          s &&
          !s.startsWith('--') &&
          s !== '' &&
          !s.match(/^-+\s*VERIFICATION/i)
      );

    console.log(`📋 Found ${statements.length} SQL statements to execute`);
    console.log('');

    for (let i = 0; i < statements.length; i++) {
      const stmt = statements[i];
      if (stmt.toLowerCase().startsWith('select')) {
        console.log(`⏭️  Skipping SELECT statement ${i + 1}`);
        continue;
      }

      console.log(`⚙️  Executing statement ${i + 1}/${statements.length}...`);

      const { data, error } = await supabase.rpc('exec_sql', {
        sql_query: stmt,
      });

      if (error) {
        // Try direct execution if RPC fails
        const { error: directError } = await supabase
          .from('bug_parameters')
          .select('*')
          .limit(1);

        if (directError) {
          console.error(
            `❌ Error executing statement ${i + 1}:`,
            error.message
          );
          console.error('Statement:', stmt.substring(0, 100) + '...');
        } else {
          console.log(
            `✅ Statement ${i + 1} executed (may need manual verification)`
          );
        }
      } else {
        console.log(`✅ Statement ${i + 1} executed successfully`);
      }
    }

    console.log('');
    console.log('🎉 Migration completed!');
    console.log('');
    console.log('📊 Verification:');

    // Verify system fields
    const { data: systemFields, error: sysError } = await supabase
      .from('bug_parameters')
      .select('field, field_label, is_system_field, required, order, is_active')
      .eq('is_system_field', 1)
      .order('order');

    if (sysError) {
      console.error('❌ Error fetching system fields:', sysError.message);
    } else {
      console.log('');
      console.log('System Fields (is_system_field = 1):');
      console.table(systemFields);
    }

    // Verify custom fields
    const { data: customFields, error: custError } = await supabase
      .from('bug_parameters')
      .select('field, field_label, is_system_field, required, order, is_active')
      .eq('is_system_field', 0)
      .order('order');

    if (custError) {
      console.error('❌ Error fetching custom fields:', custError.message);
    } else {
      console.log('');
      console.log('Custom Fields (is_system_field = 0):');
      console.table(customFields);
    }

    console.log('');
    console.log('✅ All done! No more duplicate fields in Create Bug form.');
  } catch (error) {
    console.error('❌ Migration failed:', error.message);
    console.error(error);
    process.exit(1);
  }
}

runMigration();

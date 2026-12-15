/**
 * Set Database Timezone to Asia/Jakarta (WIB - UTC+7)
 */

require('dotenv').config();
const { Client } = require('pg');

const DATABASE_URL = process.env.DATABASE_URL;

async function setTimezone() {
  console.log(
    '🕐 Setting database timezone to Asia/Jakarta (WIB - UTC+7)...\n'
  );

  const client = new Client({ connectionString: DATABASE_URL });

  try {
    await client.connect();
    console.log('✅ Connected to PostgreSQL\n');

    // 1. Show current timezone
    console.log('📋 Current timezone:');
    const currentTZ = await client.query('SHOW timezone');
    console.log(`   ${currentTZ.rows[0].TimeZone}\n`);

    // 2. Set timezone for current session
    console.log('🔧 Setting session timezone to Asia/Jakarta...');
    await client.query("SET TIME ZONE 'Asia/Jakarta'");
    console.log('✅ Session timezone set\n');

    // 3. Set timezone for database (persistent)
    console.log('🔧 Setting database default timezone...');
    await client.query(
      "ALTER DATABASE trackwise SET timezone TO 'Asia/Jakarta'"
    );
    console.log('✅ Database default timezone set\n');

    // 4. Verify new timezone
    console.log('📋 New timezone:');
    const newTZ = await client.query('SHOW timezone');
    console.log(`   ${newTZ.rows[0].TimeZone}\n`);

    // 5. Show current time in WIB
    console.log('🕐 Current time in WIB:');
    const now = await client.query('SELECT NOW() as current_time');
    console.log(`   ${now.rows[0].current_time}\n`);

    // 6. Sample timestamps from users table
    console.log('📋 Sample user timestamps (WIB):');
    const samples = await client.query(`
      SELECT 
        username,
        email,
        created_at,
        updated_at
      FROM users 
      ORDER BY created_at DESC
      LIMIT 3
    `);

    if (samples.rows.length > 0) {
      samples.rows.forEach((user, i) => {
        console.log(`\n   User ${i + 1}:`);
        console.log(`   - Username: ${user.username}`);
        console.log(`   - Email: ${user.email}`);
        console.log(`   - Created: ${user.created_at}`);
        console.log(`   - Updated: ${user.updated_at}`);
      });
    } else {
      console.log('   No users found');
    }

    console.log('\n✅ Timezone configuration complete!');
    console.log('\n📝 Notes:');
    console.log(
      '   - PostgreSQL stores timestamps in UTC internally (best practice)'
    );
    console.log(
      '   - The timezone setting affects how timestamps are DISPLAYED'
    );
    console.log('   - All queries will now show timestamps in WIB (UTC+7)');
    console.log('   - Restart your application to apply changes\n');

    await client.end();
  } catch (error) {
    console.error('\n❌ Error:', error.message);
    try {
      await client.end();
    } catch (e) {
      // ignore
    }
    process.exit(1);
  }
}

setTimezone();

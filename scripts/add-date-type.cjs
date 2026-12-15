/**
 * Quick script to add 'date' type to parameter_type enum
 */
const { Client } = require('pg');

async function addDateType() {
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
  });

  try {
    await client.connect();
    console.log('✅ Connected to database');

    // Try to add 'date' type
    try {
      await client.query("ALTER TYPE parameter_type ADD VALUE 'date'");
      console.log('✅ Added "date" type successfully');
    } catch (error) {
      if (error.message.includes('already exists')) {
        console.log('⚠️  "date" type already exists');
      } else {
        throw error;
      }
    }

    // Verify both types exist
    const result = await client.query(`
      SELECT enumlabel 
      FROM pg_enum 
      WHERE enumtypid = (SELECT oid FROM pg_type WHERE typname = 'parameter_type')
      ORDER BY enumsortorder
    `);

    console.log('\n📊 All parameter_type values:');
    result.rows.forEach((row, i) => {
      const isNew = ['date', 'datetime'].includes(row.enumlabel);
      console.log(`  ${i + 1}. ${row.enumlabel}${isNew ? ' 🆕' : ''}`);
    });

    await client.end();
    console.log('\n✨ Done!');
  } catch (error) {
    console.error('❌ Error:', error.message);
    process.exit(1);
  }
}

addDateType();

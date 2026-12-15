const { Pool } = require('pg');
const { readFileSync } = require('fs');
const { join } = require('path');
require('dotenv').config();

async function runMigration() {
  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    console.error('❌ DATABASE_URL not found in environment variables');
    process.exit(1);
  }

  const pool = new Pool({ connectionString });

  try {
    console.log(
      '🔄 Running migration: Add bug_status_qa_changed to user_notification_preferences...'
    );

    // Read migration file
    const migrationSQL = readFileSync(
      join(
        __dirname,
        '..',
        'migrations',
        '20260111_add_email_status_qa_notification.sql'
      ),
      'utf-8'
    );

    // Execute migration
    await pool.query(migrationSQL);

    console.log('✅ Migration completed successfully');

    // Verify column created
    const result = await pool.query(`
      SELECT column_name, data_type, column_default
      FROM information_schema.columns 
      WHERE table_schema = 'public' 
      AND table_name = 'user_notification_preferences'
      AND column_name = 'bug_status_qa_changed'
    `);

    if (result.rows.length > 0) {
      console.log('📋 Column created:', result.rows[0]);
    } else {
      console.log('⚠️ Column not found after migration');
    }

    await pool.end();
    process.exit(0);
  } catch (error) {
    console.error('❌ Migration failed:', error.message);
    await pool.end();
    process.exit(1);
  }
}

runMigration();

import 'dotenv/config';
import { Pool } from 'pg';

if (!process.env.DATABASE_URL) {
  console.error('❌ DATABASE_URL environment variable is not set');
  process.exit(1);
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

async function addServerField() {
  try {
    console.log('Connecting to database...');

    // Check if server type exists
    const checkType = await pool.query(`
      SELECT EXISTS (
        SELECT 1 FROM pg_type WHERE typname = 'server'
      );
    `);

    if (!checkType.rows[0].exists) {
      console.log('Creating server enum type...');
      await pool.query(`
        CREATE TYPE server AS ENUM('dev', 'staging', 'uat', 'production', 'sandbox');
      `);
      console.log('✓ Server enum type created');
    } else {
      console.log('✓ Server enum type already exists');
    }

    // Check if column exists
    const checkColumn = await pool.query(`
      SELECT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'bugs' AND column_name = 'server'
      );
    `);

    if (!checkColumn.rows[0].exists) {
      console.log('Adding server column to bugs table...');
      await pool.query(`
        ALTER TABLE bugs ADD COLUMN server server DEFAULT 'dev' NOT NULL;
      `);
      console.log('✓ Server column added to bugs table');
    } else {
      console.log('✓ Server column already exists in bugs table');
    }

    console.log('\n✅ Migration completed successfully!');
    process.exit(0);
  } catch (error) {
    console.error('❌ Error:', error.message);
    console.error('Full error:', error);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

addServerField();

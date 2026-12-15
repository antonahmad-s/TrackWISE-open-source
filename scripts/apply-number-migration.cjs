const { Client } = require('pg');

const connectionString =
  process.env.DATABASE_URL ||
  'postgresql://postgres:postgres@localhost:5432/bugtrackpro';

const client = new Client({ connectionString });

async function applyMigration() {
  try {
    await client.connect();
    console.log('Connected to database');

    // Add 'number' type to parameter_type enum
    await client.query(`
      DO $$ BEGIN
        ALTER TYPE parameter_type ADD VALUE IF NOT EXISTS 'number';
      EXCEPTION
        WHEN duplicate_object THEN null;
      END $$;
    `);
    console.log('✓ Added number type to parameter_type enum');

    // Add min_value column
    await client.query(`
      ALTER TABLE bug_parameters 
      ADD COLUMN IF NOT EXISTS min_value integer;
    `);
    console.log('✓ Added min_value column');

    // Add max_value column
    await client.query(`
      ALTER TABLE bug_parameters 
      ADD COLUMN IF NOT EXISTS max_value integer;
    `);
    console.log('✓ Added max_value column');

    console.log('\n✅ Migration completed successfully!');
  } catch (err) {
    console.error('❌ Error applying migration:', err.message);
    process.exit(1);
  } finally {
    await client.end();
  }
}

applyMigration();

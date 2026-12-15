/**
 * Migration Script: Add Date/Datetime Types to Parameter Enum
 * Phase 7C: Date Field Support - Step 1
 *
 * This script adds 'date' and 'datetime' values to the parameter_type enum
 * Usage: node apply-date-migration.cjs
 */

const { Client } = require('pg');
const fs = require('fs');
const path = require('path');

async function runMigration() {
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
  });

  try {
    console.log('🔌 Connecting to database...');
    await client.connect();
    console.log('✅ Connected successfully!\n');

    // Read the migration SQL file
    const migrationPath = path.join(
      __dirname,
      'migrations',
      'add-date-types.sql'
    );
    const migrationSQL = fs.readFileSync(migrationPath, 'utf8');

    console.log('📝 Migration SQL:');
    console.log('-----------------------------------');
    console.log(migrationSQL);
    console.log('-----------------------------------\n');

    // Split by semicolon and execute each statement
    const statements = migrationSQL
      .split(';')
      .map((s) => s.trim())
      .filter((s) => s.length > 0 && !s.startsWith('--'));

    for (const statement of statements) {
      if (statement.toUpperCase().includes('COMMENT')) {
        // Skip comment statements (they're optional)
        console.log('⏭️  Skipping comment statement');
        continue;
      }

      console.log('🔄 Executing:', statement.substring(0, 60) + '...');
      try {
        await client.query(statement);
        console.log('✅ Success\n');
      } catch (error) {
        if (error.message.includes('already exists')) {
          console.log('⚠️  Value already exists, skipping\n');
        } else {
          throw error;
        }
      }
    }

    // Verify the changes
    console.log('🔍 Verifying enum values...');
    const result = await client.query(`
      SELECT enumlabel 
      FROM pg_enum 
      WHERE enumtypid = (
        SELECT oid FROM pg_type WHERE typname = 'parameter_type'
      )
      ORDER BY enumsortorder;
    `);

    console.log('\n📊 Current parameter_type enum values:');
    result.rows.forEach((row, index) => {
      const isNew = row.enumlabel === 'date' || row.enumlabel === 'datetime';
      console.log(`  ${index + 1}. ${row.enumlabel}${isNew ? ' 🆕' : ''}`);
    });

    console.log('\n✨ Migration completed successfully!');
    console.log(
      '📅 Date and datetime types are now available for custom parameters.'
    );
  } catch (error) {
    console.error('\n❌ Migration failed:', error.message);
    console.error(error.stack);
    process.exit(1);
  } finally {
    await client.end();
    console.log('\n🔌 Database connection closed.');
  }
}

// Run the migration
runMigration();

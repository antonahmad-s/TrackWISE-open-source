/**
 * Script to run permissions migration
 * This will:
 * 1. Create permissions table
 * 2. Update roles table with new columns
 * 3. Insert default permissions
 * 4. Update existing roles with new permission structure
 */

const { config } = require('dotenv');
const { Client } = require('pg');
const fs = require('fs');
const path = require('path');

// Load environment variables
config();

async function runMigration() {
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
  });

  try {
    console.log('🔄 Connecting to database...');
    await client.connect();
    console.log('✅ Connected to database');

    // Read migration file
    const migrationPath = path.join(
      __dirname,
      'migrations',
      '0003_add_permissions_and_update_roles.sql'
    );

    console.log(`📖 Reading migration file: ${migrationPath}`);
    const migrationSQL = fs.readFileSync(migrationPath, 'utf-8');

    console.log('🔄 Running migration...');
    console.log('This will:');
    console.log('  1. Create permissions table');
    console.log('  2. Add color, icon, and sort_order columns to roles table');
    console.log('  3. Insert 40+ system permissions');
    console.log('  4. Update existing roles with new permission structure');
    console.log('');

    // Execute migration
    await client.query(migrationSQL);

    console.log('✅ Migration completed successfully!');
    console.log('');
    console.log('📊 Summary:');
    console.log('  - permissions table created');
    console.log('  - System permissions inserted');
    console.log('  - roles table updated with new columns');
    console.log('  - All existing roles updated with new permissions');
    console.log('');
    console.log('QA role now includes:');
    console.log('  ✅ settings.view permission');
    console.log('  ✅ All bug management permissions');
    console.log('  ✅ Report view and export permissions');
    console.log('');
    console.log('All roles are now parameterized and stored in the database!');
  } catch (error) {
    console.error('❌ Migration failed:', error);
    if (error instanceof Error) {
      console.error('Error message:', error.message);
    }
    process.exit(1);
  } finally {
    await client.end();
    console.log('🔌 Database connection closed');
  }
}

runMigration();

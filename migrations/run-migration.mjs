/**
 * Database Migration Runner
 * Applies SQL migration files to PostgreSQL database
 */

import { readFileSync } from 'fs';
import { Pool } from 'pg';
import { fileURLToPath } from 'url';
import { dirname, resolve } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Database connection
const pool = new Pool({
  connectionString:
    process.env.DATABASE_URL ||
    'postgresql://postgres:postgres@localhost:5432/bugtrack',
});

async function runMigration(migrationFile) {
  try {
    console.log(`\n📦 Running migration: ${migrationFile}`);

    // Read migration file
    const migrationPath = resolve(__dirname, '..', migrationFile);
    const sql = readFileSync(migrationPath, 'utf-8');

    console.log(`📄 Migration file loaded (${sql.length} bytes)`);

    // Execute migration
    console.log('🔄 Executing migration...');
    await pool.query(sql);

    console.log('✅ Migration completed successfully!');

    // Verify tables were created
    const result = await pool.query(`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public' 
      AND table_name IN ('user_sessions', 'security_events')
      ORDER BY table_name
    `);

    console.log('\n📊 Tables created:');
    result.rows.forEach((row) => {
      console.log(`  ✓ ${row.table_name}`);
    });

    // Check indexes
    const indexes = await pool.query(`
      SELECT tablename, indexname 
      FROM pg_indexes 
      WHERE schemaname = 'public' 
      AND tablename IN ('user_sessions', 'security_events')
      ORDER BY tablename, indexname
    `);

    console.log('\n📑 Indexes created:');
    indexes.rows.forEach((row) => {
      console.log(`  ✓ ${row.tablename}.${row.indexname}`);
    });
  } catch (error) {
    console.error('❌ Migration failed:', error.message);
    console.error('\nError details:', error);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

// Get migration file from command line arguments
const migrationFile = process.argv[2];

if (!migrationFile) {
  console.error('Usage: node run-migration.mjs <migration-file>');
  console.error(
    'Example: node run-migration.mjs migrations/20251224_session_tracking.sql'
  );
  process.exit(1);
}

runMigration(migrationFile);

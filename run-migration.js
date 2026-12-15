import { pool } from './server/db.js';
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

async function runMigration() {
  try {
    console.log('🔄 Running session tracking migration...');

    // Read migration file
    const migrationSQL = readFileSync(
      join(__dirname, 'migrations', '20251224_session_tracking.sql'),
      'utf-8'
    );

    // Execute migration
    await pool.query(migrationSQL);

    console.log('✅ Migration completed successfully');

    // Verify tables created
    const result = await pool.query(`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public' 
      AND table_name IN ('user_sessions', 'security_events')
    `);

    console.log(
      '📋 Tables created:',
      result.rows.map((r) => r.table_name)
    );

    process.exit(0);
  } catch (error) {
    console.error('❌ Migration failed:', error);
    process.exit(1);
  }
}

runMigration();

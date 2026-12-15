import { pool } from './server/db';
import { readFileSync } from 'fs';
import { join } from 'path';
import { fileURLToPath } from 'url';
import { dirname } from 'path';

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
      result.rows.map((r: any) => r.table_name)
    );

    await pool.end();
    process.exit(0);
  } catch (error: any) {
    console.error('❌ Migration failed:', error.message);
    await pool.end();
    process.exit(1);
  }
}

runMigration();

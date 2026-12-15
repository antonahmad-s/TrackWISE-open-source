import 'dotenv/config';
import { db } from './server/db';
import { sql } from 'drizzle-orm';
import fs from 'fs';

async function runMigration() {
  console.log('🔄 Running comment history migration...');

  const migrationSQL = fs.readFileSync(
    'migrations/20260105_comment_history.sql',
    'utf-8'
  );

  try {
    await db.execute(sql.raw(migrationSQL));
    console.log('✅ Comment history migration completed successfully');
  } catch (error: any) {
    console.error('❌ Migration failed:', error.message);
    throw error;
  }
}

runMigration()
  .then(() => {
    console.log('✨ All done!');
    process.exit(0);
  })
  .catch((error) => {
    console.error('Error:', error);
    process.exit(1);
  });

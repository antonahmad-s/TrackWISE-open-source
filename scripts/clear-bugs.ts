// Delete only bugs
import 'dotenv/config';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { bugs, comments, activityLogs, notifications } from './shared/schema';

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

const db = drizzle(pool);

async function clearBugs() {
  try {
    console.log('🗑️  Clearing bugs and related data...\n');

    // Delete in correct order (respect foreign keys)
    await db.delete(notifications);
    console.log('  ✅ Deleted notifications');

    await db.delete(activityLogs);
    console.log('  ✅ Deleted activity logs');

    await db.delete(comments);
    console.log('  ✅ Deleted comments');

    await db.delete(bugs);
    console.log('  ✅ Deleted bugs');

    console.log('\n✅ All bugs cleared successfully\n');
    console.log('ℹ️  Run: npx tsx force-seed-bugs.ts to create new bugs');
    console.log('');

    await pool.end();
    process.exit(0);
  } catch (error) {
    console.error('❌ Error clearing bugs:', error);
    await pool.end();
    process.exit(1);
  }
}

clearBugs();

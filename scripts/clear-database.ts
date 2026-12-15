// Re-seed database with demo data
import 'dotenv/config';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import {
  users,
  bugs,
  comments,
  activityLogs,
  notifications,
} from './shared/schema';
import { sql } from 'drizzle-orm';

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

const db = drizzle(pool);

async function reseedDatabase() {
  try {
    console.log('🗑️  Clearing existing data...');

    // Delete in correct order (respect foreign keys)
    await db.delete(notifications);
    await db.delete(activityLogs);
    await db.delete(comments);
    await db.delete(bugs);
    await db.delete(users);

    console.log('✅ All data cleared successfully');
    console.log('');
    console.log(
      'ℹ️  Restart the server (npm run dev) to automatically seed demo data'
    );
    console.log('');

    await pool.end();
    process.exit(0);
  } catch (error) {
    console.error('❌ Error clearing database:', error);
    await pool.end();
    process.exit(1);
  }
}

reseedDatabase();

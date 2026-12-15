import 'dotenv/config';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { users } from './shared/schema';

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

const db = drizzle(pool);

async function checkUsers() {
  try {
    console.log('🔍 Checking users in database...\n');

    const allUsers = await db.select().from(users);

    console.log(`📊 Total users found: ${allUsers.length}\n`);

    if (allUsers.length > 0) {
      console.log('👥 Users:');
      allUsers.forEach((user, index) => {
        console.log(
          `  ${index + 1}. ${user.username} (${user.role}) - ${user.email}`
        );
      });
    } else {
      console.log('⚠️  No users found in database!');
      console.log(
        'ℹ️  Run: npx tsx force-seed-bugs.ts (it will create users too)'
      );
    }

    await pool.end();
    process.exit(0);
  } catch (error) {
    console.error('❌ Error checking users:', error);
    await pool.end();
    process.exit(1);
  }
}

checkUsers();

import { sql, eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import dotenv from 'dotenv';
import { telegramNotificationSettings } from './shared/schema.js';

dotenv.config();

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const db = drizzle(pool);

async function testUpdate() {
  try {
    // First, delete any existing record for this user
    await db
      .delete(telegramNotificationSettings)
      .where(
        eq(
          telegramNotificationSettings.userId,
          'decc2161-f234-4fd6-ade4-3c7e6f05e0ac'
        )
      );

    console.log('Deleted existing record');

    // Now try insert with onConflictDoUpdate
    const result = await db
      .insert(telegramNotificationSettings)
      .values({
        userId: 'decc2161-f234-4fd6-ade4-3c7e6f05e0ac',
        bugAssigned: 1,
        bugStatusChanged: 1,
        bugCommented: 0,
        bugCreated: 0,
        bugUpdated: 1,
        telegramEnabled: 1,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: telegramNotificationSettings.userId,
        set: {
          bugAssigned: 1,
          bugStatusChanged: 1,
          bugCommented: 0,
          bugCreated: 0,
          bugUpdated: 1,
          telegramEnabled: 1,
          updatedAt: new Date(),
        },
      })
      .returning();

    console.log('Upsert result:', result);
  } catch (e) {
    console.error('Upsert error:', e);
  } finally {
    await pool.end();
  }
}

testUpdate();

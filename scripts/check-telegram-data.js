import dotenv from 'dotenv';
dotenv.config();

import { db } from './server/db.js';
import { telegramNotificationSettings } from './shared/schema.js';

async function checkData() {
  try {
    const result = await db.select().from(telegramNotificationSettings);
    console.log('Records:', result.length);
    console.log('Sample:', result.slice(0, 3));

    // Check for duplicates
    const userIds = result.map((r) => r.userId);
    const uniqueUserIds = new Set(userIds);
    console.log('Unique userIds:', uniqueUserIds.size);
    console.log('Total records:', userIds.length);

    if (uniqueUserIds.size !== userIds.length) {
      console.log('DUPLICATE USERIDS FOUND!');
    }
  } catch (e) {
    console.error('Error:', e);
  } finally {
    process.exit(0);
  }
}

checkData();

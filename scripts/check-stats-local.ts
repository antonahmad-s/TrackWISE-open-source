import 'dotenv/config';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { bugs } from './shared/schema';
import { sql } from 'drizzle-orm';

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

const db = drizzle(pool, { schema: { bugs } });

async function checkStats() {
  try {
    console.log('🔍 Checking local database statistics...\n');

    // Get all bugs
    const allBugs = await db.select().from(bugs);
    console.log(`📊 Total bugs in database: ${allBugs.length}\n`);

    // Get status breakdown
    const statusStats = await db
      .select({
        status: bugs.status,
        count: sql<number>`count(*)`.as('count'),
      })
      .from(bugs)
      .groupBy(bugs.status);

    console.log('📋 Status breakdown:');
    statusStats.forEach((stat) => {
      console.log(`  - ${stat.status}: ${stat.count}`);
    });
    console.log();

    // Get priority breakdown
    const priorityStats = await db
      .select({
        priority: bugs.priority,
        count: sql<number>`count(*)`.as('count'),
      })
      .from(bugs)
      .groupBy(bugs.priority);

    console.log('🎯 Priority breakdown:');
    priorityStats.forEach((stat) => {
      console.log(`  - ${stat.priority}: ${stat.count}`);
    });
    console.log();

    // Calculate total from status counts
    const totalFromStatus = statusStats.reduce(
      (sum, stat) => sum + Number(stat.count),
      0
    );
    console.log(`✅ Total from status aggregation: ${totalFromStatus}`);

    await pool.end();
    process.exit(0);
  } catch (error) {
    console.error('❌ Error checking stats:', error);
    await pool.end();
    process.exit(1);
  }
}

checkStats();

import 'dotenv/config';
import { drizzle } from 'drizzle-orm/neon-http';
import { neon } from '@neondatabase/serverless';
import { bugs } from './shared/schema';
import { sql } from 'drizzle-orm';

const sqlClient = neon(process.env.DATABASE_URL!);
const db = drizzle(sqlClient);

async function checkStats() {
  try {
    console.log('🔍 Checking database statistics via HTTP...\n');
    console.log(
      '📡 Using DATABASE_URL:',
      process.env.DATABASE_URL?.substring(0, 50) + '...\n'
    );

    // Get all bugs
    const allBugs = await db.select().from(bugs);
    console.log(`📊 Total bugs in database: ${allBugs.length}\n`);

    // Get status breakdown
    const statusStats = await db
      .select({
        status: bugs.status,
        count: sql<number>`count(*)::int`.as('count'),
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
        count: sql<number>`count(*)::int`.as('count'),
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

    process.exit(0);
  } catch (error) {
    console.error('❌ Error checking stats:', error);
    process.exit(1);
  }
}

checkStats();

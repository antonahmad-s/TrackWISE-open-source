import { db } from './server/db';
import { bugs } from './shared/schema';

async function checkBugs() {
  try {
    console.log('🔍 Checking bugs in database...\n');

    const allBugs = await db.select().from(bugs);

    console.log(`📊 Total bugs found: ${allBugs.length}\n`);

    if (allBugs.length > 0) {
      console.log('📋 Bug IDs:');
      allBugs.forEach((bug, index) => {
        console.log(`  ${index + 1}. BUG-${bug.bugNumber} - ${bug.title}`);
      });
    } else {
      console.log('⚠️  No bugs found in database!');
      console.log('ℹ️  Run: npx tsx seed-database.ts');
    }

    process.exit(0);
  } catch (error) {
    console.error('❌ Error checking bugs:', error);
    process.exit(1);
  }
}

checkBugs();

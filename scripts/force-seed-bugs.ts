// Force seed bugs even if users exist
import 'dotenv/config';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { bugs, users } from './shared/schema';
import { sql } from 'drizzle-orm';

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

const db = drizzle(pool);

async function forceSeedBugs() {
  try {
    console.log('🌱 Force seeding bugs...\n');

    // Get all users
    const allUsers = await db.select().from(users);

    if (allUsers.length === 0) {
      console.log('❌ No users found! Please create users first.');
      await pool.end();
      process.exit(1);
    }

    console.log(`✅ Found ${allUsers.length} users`);

    const admin = allUsers.find((u) => u.role === 'admin') || allUsers[0];
    const qa = allUsers.find((u) => u.role === 'qa') || allUsers[0];
    const be = allUsers.find((u) => u.role === 'be') || allUsers[0];

    console.log(`   Admin: ${admin.username}`);
    console.log(`   QA: ${qa.username}`);
    console.log(`   BE: ${be.username}\n`);

    // Check existing bugs
    const existingBugs = await db.select().from(bugs);
    console.log(`📊 Current bugs count: ${existingBugs.length}\n`);

    if (existingBugs.length > 0) {
      console.log(
        '⚠️  Bugs already exist. Clear them first? (Delete manually via clear-database.ts)'
      );
      console.log('   Or delete bugs: DELETE FROM bugs;');
      await pool.end();
      process.exit(0);
    }

    // Create demo bugs
    const demoBugs = [
      {
        bugNumber: 1,
        title: 'Login page not responsive on mobile devices',
        description:
          'The login page layout breaks on screens smaller than 768px. Buttons overlap and input fields are cut off.',
        stepsToReproduce:
          '1. Open login page on mobile device\n2. Observe layout issues\n3. Try to interact with buttons',
        expectedBehavior:
          'Login page should be fully responsive across all device sizes',
        actualBehavior: 'Layout breaks on mobile, making it unusable',
        status: 'new' as const,
        priority: 'high' as const,
        severity: 'major' as const,
        environment: 'production' as const,
        projectName: 'TrackWise',
        service: 'web-app' as const,
        reporterId: qa.id,
        assigneeId: be.id,
      },
      {
        bugNumber: 2,
        title: 'API returns 500 error when creating new bug with attachments',
        description:
          'Server throws internal error when attempting to upload attachments larger than 5MB',
        stepsToReproduce:
          '1. Navigate to Create Bug page\n2. Fill in required fields\n3. Attach file larger than 5MB\n4. Submit form',
        expectedBehavior:
          'File should upload successfully or show validation error',
        actualBehavior: 'Server returns 500 Internal Server Error',
        status: 'in_progress' as const,
        priority: 'critical' as const,
        severity: 'critical' as const,
        environment: 'production' as const,
        projectName: 'TrackWise',
        service: 'web-app' as const,
        reporterId: qa.id,
        assigneeId: be.id,
      },
      {
        bugNumber: 3,
        title: 'User profile picture upload fails silently',
        description:
          'When uploading a profile picture, the UI shows success but image is not saved',
        stepsToReproduce:
          '1. Go to Profile Settings\n2. Click on "Upload Picture"\n3. Select an image file\n4. Click Save',
        expectedBehavior: 'Profile picture should be uploaded and displayed',
        actualBehavior: 'Success message shown but picture not saved',
        status: 'testing' as const,
        priority: 'medium' as const,
        severity: 'minor' as const,
        environment: 'staging' as const,
        projectName: 'TrackWise',
        service: 'web-app' as const,
        reporterId: qa.id,
        assigneeId: be.id,
      },
      {
        bugNumber: 4,
        title: 'Dashboard statistics not updating in real-time',
        description:
          'Bug count and status statistics on dashboard require page refresh to update',
        stepsToReproduce:
          '1. Open dashboard\n2. Create a new bug in another tab\n3. Return to dashboard tab',
        expectedBehavior: 'Statistics should update automatically',
        actualBehavior: 'User must manually refresh the page',
        status: 'resolved' as const,
        priority: 'low' as const,
        severity: 'trivial' as const,
        environment: 'production' as const,
        projectName: 'TrackWise',
        service: 'web-app' as const,
        reporterId: qa.id,
        assigneeId: be.id,
      },
      {
        bugNumber: 5,
        title: 'Email notifications not being sent for bug assignments',
        description:
          'Users are not receiving email notifications when bugs are assigned to them',
        stepsToReproduce:
          '1. Assign a bug to a user\n2. Check user email inbox',
        expectedBehavior: 'User should receive notification email',
        actualBehavior: 'No email is sent',
        status: 'new' as const,
        priority: 'high' as const,
        severity: 'major' as const,
        environment: 'production' as const,
        projectName: 'TrackWise',
        service: 'web-app' as const,
        reporterId: admin.id,
        assigneeId: be.id,
      },
      {
        bugNumber: 6,
        title: 'Bug search returns incorrect results',
        description:
          'Search functionality returns bugs that do not match search criteria',
        stepsToReproduce:
          '1. Use search bar\n2. Enter "login"\n3. Results include bugs about "dashboard"',
        expectedBehavior: 'Only relevant bugs should be returned',
        actualBehavior: 'Irrelevant bugs appear in results',
        status: 'in_progress' as const,
        priority: 'medium' as const,
        severity: 'minor' as const,
        environment: 'staging' as const,
        projectName: 'TrackWise',
        service: 'web-app' as const,
        reporterId: qa.id,
        assigneeId: be.id,
      },
      {
        bugNumber: 7,
        title: 'Dark mode theme not persisting across sessions',
        description:
          'User theme preference resets to light mode after logging out',
        stepsToReproduce: '1. Switch to dark mode\n2. Log out\n3. Log back in',
        expectedBehavior: 'Theme preference should be saved',
        actualBehavior: 'Resets to default light mode',
        status: 'new' as const,
        priority: 'low' as const,
        severity: 'trivial' as const,
        environment: 'production' as const,
        projectName: 'TrackWise',
        service: 'web-app' as const,
        reporterId: qa.id,
        assigneeId: be.id,
      },
      {
        bugNumber: 8,
        title: 'Performance degradation with large number of comments',
        description: 'Bugs with >100 comments take several seconds to load',
        stepsToReproduce:
          '1. Navigate to bug with many comments\n2. Observe loading time',
        expectedBehavior:
          'Page should load quickly regardless of comment count',
        actualBehavior: 'Significant delay when loading comments',
        status: 'testing' as const,
        priority: 'medium' as const,
        severity: 'minor' as const,
        environment: 'staging' as const,
        projectName: 'TrackWise',
        service: 'web-app' as const,
        reporterId: qa.id,
        assigneeId: be.id,
      },
      {
        bugNumber: 9,
        title: 'XSS vulnerability in comment section',
        description: 'Unescaped HTML in comments allows script injection',
        stepsToReproduce:
          '1. Add comment with <script> tag\n2. Page executes the script',
        expectedBehavior: 'HTML should be escaped and not executed',
        actualBehavior: 'Scripts can be injected and executed',
        status: 'resolved' as const,
        priority: 'critical' as const,
        severity: 'critical' as const,
        environment: 'production' as const,
        projectName: 'TrackWise',
        service: 'web-app' as const,
        reporterId: admin.id,
        assigneeId: be.id,
      },
      {
        bugNumber: 10,
        title: 'Export to PDF feature generates corrupted files',
        description: 'Exporting bug reports to PDF results in unreadable files',
        stepsToReproduce:
          '1. Select bugs to export\n2. Click "Export to PDF"\n3. Try to open generated file',
        expectedBehavior: 'Valid PDF file should be generated',
        actualBehavior: 'PDF is corrupted and cannot be opened',
        status: 'new' as const,
        priority: 'high' as const,
        severity: 'major' as const,
        environment: 'production' as const,
        projectName: 'TrackWise',
        service: 'web-app' as const,
        reporterId: qa.id,
        assigneeId: be.id,
      },
    ];

    console.log(`🔄 Creating ${demoBugs.length} demo bugs...\n`);

    for (const bugData of demoBugs) {
      await db.insert(bugs).values(bugData);
      console.log(`  ✅ BUG-${bugData.bugNumber}: ${bugData.title}`);
    }

    console.log(`\n✅ Successfully created ${demoBugs.length} bugs!`);
    console.log('');
    console.log('ℹ️  You can now test the application:');
    console.log('   1. Refresh browser at http://localhost:5000');
    console.log('   2. Login with the admin account you created');
    console.log('   3. Click any bug from dashboard');
    console.log('');

    await pool.end();
    process.exit(0);
  } catch (error) {
    console.error('❌ Error seeding bugs:', error);
    await pool.end();
    process.exit(1);
  }
}

forceSeedBugs();

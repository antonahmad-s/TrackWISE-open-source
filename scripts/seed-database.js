// Complete Database Seeding Script with Roles
import pg from 'pg';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import { randomUUID } from 'crypto';

// Load environment variables
dotenv.config();

const { Pool } = pg;

// Password for demo users. Set SEED_DEMO_PASSWORD, otherwise a random one is generated and printed.
const SEED_PASSWORD = process.env.SEED_DEMO_PASSWORD || randomUUID();

// Use DATABASE_URL from .env if available, otherwise use localhost
const pool = process.env.DATABASE_URL
  ? new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl:
        process.env.NODE_ENV === 'production'
          ? { rejectUnauthorized: false }
          : false,
    })
  : new Pool({
      host: 'localhost',
      port: 5432,
      database: 'trackwise',
      user: 'postgres',
      password: process.env.DB_PASSWORD || '',
    });

console.log(
  '🔗 Connecting to:',
  process.env.DATABASE_URL ? 'Supabase' : 'localhost'
);

// Demo users with different roles
const demoUsers = [
  {
    username: 'superadmin',
    password: SEED_PASSWORD,
    email: 'superadmin@example.com',
    fullName: 'Super Admin',
    role: 'superadmin',
  },
  {
    username: 'admin',
    password: SEED_PASSWORD,
    email: 'admin@example.com',
    fullName: 'Admin User',
    role: 'admin',
  },
  {
    username: 'qa.tester',
    password: SEED_PASSWORD,
    email: 'qa@example.com',
    fullName: 'QA Tester',
    role: 'qa',
  },
  {
    username: 'backend.dev',
    password: SEED_PASSWORD,
    email: 'backend@example.com',
    fullName: 'Backend Developer',
    role: 'be',
  },
  {
    username: 'frontend.dev',
    password: SEED_PASSWORD,
    email: 'frontend@example.com',
    fullName: 'Frontend Developer',
    role: 'fe',
  },
  {
    username: 'mobile.dev',
    password: SEED_PASSWORD,
    email: 'mobile@example.com',
    fullName: 'Mobile Developer',
    role: 'mobile',
  },
  {
    username: 'project.manager',
    password: SEED_PASSWORD,
    email: 'pm@example.com',
    fullName: 'Project Manager',
    role: 'pm',
  },
];

async function seedDatabase() {
  try {
    console.log('🚀 Starting database seeding...\n');

    // Step 1: Check if role enum exists, if not create it
    console.log('📋 Step 1: Creating role enum...');
    await pool.query(`
      DO $$ BEGIN
        CREATE TYPE role AS ENUM ('superadmin', 'admin', 'qa', 'be', 'fe', 'mobile', 'pm');
      EXCEPTION
        WHEN duplicate_object THEN null;
      END $$;
    `);
    console.log('✅ Role enum ready\n');

    // Step 2: Add role column if it doesn't exist
    console.log('📋 Step 2: Adding role column to users table...');
    await pool.query(`
      DO $$ BEGIN
        ALTER TABLE users ADD COLUMN role role NOT NULL DEFAULT 'qa';
      EXCEPTION
        WHEN duplicate_column THEN null;
      END $$;
    `);
    console.log('✅ Role column ready\n');

    // Step 3: Clear existing data
    console.log('📋 Step 3: Clearing existing data...');
    await pool.query('DELETE FROM activity_logs');
    await pool.query('DELETE FROM comments');
    await pool.query('DELETE FROM attachments');
    await pool.query('DELETE FROM bugs');
    await pool.query('DELETE FROM users');
    console.log('✅ Existing data cleared\n');

    // Step 4: Insert demo users
    console.log('📋 Step 4: Inserting demo users...');
    const userIds = {};

    for (const user of demoUsers) {
      const hashedPassword = await bcrypt.hash(user.password, 10);
      const result = await pool.query(
        `INSERT INTO users (username, password, email, full_name, role, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, NOW(), NOW())
         RETURNING id`,
        [user.username, hashedPassword, user.email, user.fullName, user.role]
      );
      userIds[user.username] = result.rows[0].id;
      console.log(`  ✅ ${user.username} (${user.role})`);
    }
    console.log('');

    // Step 5: Insert demo bugs
    console.log('📋 Step 5: Inserting demo bugs...');

    const demoBugs = [
      {
        title: 'Login button is unresponsive on mobile',
        description:
          'The login button cannot be tapped on a 375x667 mobile screen',
        stepsToReproduce:
          '1. Open the app on mobile\n2. Go to the login page\n3. Tap the login button',
        expectedBehavior: 'The login button works and redirects to the dashboard',
        actualBehavior: 'The button does not respond and shows no visual feedback',
        status: 'new',
        priority: 'high',
        severity: 'major',
        reporterId: userIds['qa.tester'],
        assigneeId: userIds['frontend.dev'],
        environment: 'production',
        browser: 'iOS Safari 17',
        version: '2.1.0',
        tags: ['mobile', 'ui', 'login'],
      },
      {
        title: 'API endpoint /api/users returns 500 error',
        description:
          'The endpoint that lists users returns a 500 error when called',
        stepsToReproduce: '1. Call GET /api/users\n2. Observe response',
        expectedBehavior: 'Return list of users with 200 status',
        actualBehavior: 'Returns 500 Internal Server Error',
        status: 'in_progress',
        priority: 'critical',
        severity: 'critical',
        reporterId: userIds['qa.tester'],
        assigneeId: userIds['backend.dev'],
        environment: 'uat',
        browser: 'Postman',
        version: '2.1.0',
        tags: ['api', 'backend', 'critical'],
      },
      {
        title: 'Dashboard chart shows no data',
        description:
          'The dashboard chart shows "No data available" although data exists in the database',
        stepsToReproduce:
          '1. Log in\n2. Open the dashboard\n3. Look at the chart section',
        expectedBehavior: 'The chart displays bug statistics',
        actualBehavior: 'The chart is empty with the message "No data available"',
        status: 'testing',
        priority: 'medium',
        severity: 'minor',
        reporterId: userIds['qa.tester'],
        assigneeId: userIds['frontend.dev'],
        environment: 'staging',
        browser: 'Chrome 120',
        version: '2.0.5',
        tags: ['dashboard', 'chart', 'ui'],
      },
      {
        title: 'Notification is not shown when a new bug is created',
        description:
          'The real-time notification does not appear for the assignee when a bug is assigned to them',
        stepsToReproduce:
          '1. User A creates a bug and assigns it to User B\n2. User B is online\n3. Check notifications',
        expectedBehavior: 'User B receives a real-time notification',
        actualBehavior: 'No notification appears until the page is refreshed',
        status: 'new',
        priority: 'medium',
        severity: 'minor',
        reporterId: userIds['project.manager'],
        assigneeId: userIds['backend.dev'],
        environment: 'production',
        browser: 'Chrome 120',
        version: '2.1.0',
        tags: ['notification', 'websocket', 'realtime'],
      },
      {
        title: 'File upload fails for files larger than 5MB',
        description:
          'Uploading an attachment times out for files larger than 5MB',
        stepsToReproduce:
          '1. Open a bug detail page\n2. Upload a file larger than 5MB\n3. Observe the error',
        expectedBehavior: 'The file uploads, or a clear size-limit message is shown',
        actualBehavior: 'Request times out after 30 seconds',
        status: 'resolved',
        priority: 'low',
        severity: 'trivial',
        reporterId: userIds['qa.tester'],
        assigneeId: userIds['backend.dev'],
        environment: 'uat',
        browser: 'Firefox 121',
        version: '2.0.8',
        tags: ['upload', 'attachment', 'file'],
      },
      {
        title: 'Dark mode is not persisted in localStorage',
        description: 'The dark mode setting is lost after refreshing the page',
        stepsToReproduce:
          '1. Turn dark mode on\n2. Refresh the page\n3. The theme falls back to light',
        expectedBehavior: 'The dark mode setting is persisted in localStorage',
        actualBehavior: 'Dark mode resets to the default (light)',
        status: 'closed',
        priority: 'low',
        severity: 'trivial',
        reporterId: userIds['qa.tester'],
        assigneeId: userIds['frontend.dev'],
        environment: 'production',
        browser: 'Chrome 120',
        version: '2.0.3',
        tags: ['ui', 'theme', 'settings'],
      },
      {
        title: 'Search bar does not filter by environment',
        description:
          'The environment filter (dev/uat/production) in the search bar does not work',
        stepsToReproduce:
          '1. Go to bug list\n2. Select environment filter "Production"\n3. Observe results',
        expectedBehavior: 'Only bugs from production are shown',
        actualBehavior: 'All bugs are shown, ignoring the filter',
        status: 'new',
        priority: 'high',
        severity: 'major',
        reporterId: userIds['project.manager'],
        assigneeId: userIds['frontend.dev'],
        environment: 'production',
        browser: 'Chrome 120',
        version: '2.1.0',
        tags: ['filter', 'search', 'ui'],
      },
      {
        title: 'Database connection pool exhausted',
        description:
          'The app crashes with a "too many clients" error after running for 2 hours',
        stepsToReproduce:
          '1. Start server\n2. Wait for 2 hours with normal traffic\n3. Server crashes',
        expectedBehavior: 'Connection pool properly managed',
        actualBehavior: 'PostgreSQL max_connections reached',
        status: 'in_progress',
        priority: 'critical',
        severity: 'critical',
        reporterId: userIds['backend.dev'],
        assigneeId: userIds['backend.dev'],
        environment: 'production',
        browser: 'N/A',
        version: '2.1.0',
        tags: ['database', 'performance', 'critical'],
      },
    ];

    let bugNumber = 1;
    for (const bug of demoBugs) {
      const result = await pool.query(
        `INSERT INTO bugs (
          bug_number, title, description, steps_to_reproduce, expected_behavior, actual_behavior,
          status, priority, severity, reporter_id, assignee_id, environment, project_name, service, browser, version, tags,
          created_at, updated_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, NOW(), NOW())
        RETURNING id`,
        [
          bugNumber++,
          bug.title,
          bug.description,
          bug.stepsToReproduce,
          bug.expectedBehavior,
          bug.actualBehavior,
          bug.status,
          bug.priority,
          bug.severity,
          bug.reporterId,
          bug.assigneeId,
          bug.environment,
          'TrackWISE', // Default project name
          'web-app', // Default service
          bug.browser,
          bug.version,
          bug.tags,
        ]
      );
      console.log(
        `  ✅ BUG-${bugNumber - 1}: ${bug.title.substring(0, 50)}...`
      );
    }
    console.log('');

    console.log('✅ Database seeding completed successfully!\n');
    console.log('📊 Summary:');
    console.log(`   - ${demoUsers.length} users created`);
    console.log(`   - ${demoBugs.length} bugs created`);
    console.log('');
    console.log('Demo users created. Login with any username above and password:', SEED_PASSWORD);
    console.log('');

    await pool.end();
  } catch (error) {
    console.error('❌ Error seeding database:', error);
    await pool.end();
    process.exit(1);
  }
}

seedDatabase();

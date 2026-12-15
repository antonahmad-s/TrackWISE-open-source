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
      database: 'TrackWise',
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
        title: 'Login button tidak responsive di mobile',
        description:
          'Button login tidak bisa diklik pada layar mobile dengan resolusi 375x667',
        stepsToReproduce:
          '1. Buka aplikasi di mobile\n2. Masuk ke halaman login\n3. Coba klik tombol login',
        expectedBehavior: 'Button login bisa diklik dan mengarah ke dashboard',
        actualBehavior: 'Button tidak merespon klik, tidak ada feedback visual',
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
          'Endpoint untuk mengambil daftar users mengembalikan error 500 ketika dipanggil',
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
        title: 'Dashboard chart tidak menampilkan data',
        description:
          'Chart di dashboard menunjukkan "No data available" padahal ada data di database',
        stepsToReproduce:
          '1. Login ke aplikasi\n2. Buka dashboard\n3. Lihat chart section',
        expectedBehavior: 'Chart menampilkan data statistik bugs',
        actualBehavior: 'Chart kosong dengan message "No data available"',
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
        title: 'Notification tidak muncul saat bug baru dibuat',
        description:
          'Real-time notification tidak muncul untuk assignee ketika bug baru di-assign ke mereka',
        stepsToReproduce:
          '1. User A create bug dan assign ke User B\n2. User B sedang online\n3. Check notification',
        expectedBehavior: 'User B mendapat notification real-time',
        actualBehavior: 'Notification tidak muncul, harus refresh page',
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
        title: 'File upload gagal untuk file > 5MB',
        description:
          'Upload attachment gagal dengan error timeout untuk file berukuran lebih dari 5MB',
        stepsToReproduce:
          '1. Buka bug detail\n2. Upload file > 5MB\n3. Observe error',
        expectedBehavior: 'File berhasil diupload atau ada message size limit',
        actualBehavior: 'Request timeout setelah 30 detik',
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
        title: 'Dark mode tidak tersimpan di localStorage',
        description: 'Setting dark mode hilang setelah user refresh page',
        stepsToReproduce:
          '1. Toggle dark mode ON\n2. Refresh page\n3. Dark mode kembali ke light',
        expectedBehavior: 'Dark mode setting persisted di localStorage',
        actualBehavior: 'Dark mode reset ke default (light)',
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
        title: 'Search bar tidak filter by environment',
        description:
          'Filter environment (DEV/UAT/Production) di search bar tidak berfungsi',
        stepsToReproduce:
          '1. Go to bug list\n2. Select environment filter "Production"\n3. Observe results',
        expectedBehavior: 'Hanya menampilkan bugs dari Production',
        actualBehavior: 'Menampilkan semua bugs tanpa filter',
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
          'Aplikasi crash dengan error "too many clients" setelah 2 jam berjalan',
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
          'TrackWise', // Default project name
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

import { createClient } from '@supabase/supabase-js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import pkg from 'pg';
const { Client } = pkg;

// Get __dirname equivalent for ES modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load environment variables from multiple possible locations
const envPaths = [
  path.join(__dirname, '.env.local'),
  path.join(__dirname, '.env'),
  path.join(__dirname, '.dev.vars'),
];

let envLoaded = false;
for (const envPath of envPaths) {
  if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath });
    console.log(`📄 Loaded environment from: ${envPath}`);
    envLoaded = true;
    break;
  }
}

if (!envLoaded) {
  console.error(
    '❌ No environment file found (.env.local, .env, or .dev.vars)'
  );
  process.exit(1);
}

// Try Supabase first, fallback to local PostgreSQL
let supabase = null;
let pgClient = null;
let useSupabase = false;

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = process.env.DATABASE_URL;

console.log('🔍 Environment check:');
console.log('SUPABASE_URL:', supabaseUrl ? '✅ Set' : '❌ Missing');
console.log(
  'SUPABASE_SERVICE_ROLE_KEY:',
  supabaseServiceKey ? '✅ Set' : '❌ Missing'
);
console.log('DATABASE_URL:', databaseUrl ? '✅ Set' : '❌ Missing');

// For now, force using local PostgreSQL since Supabase connection is failing
const FORCE_LOCAL = true;

if (FORCE_LOCAL) {
  console.log(
    '🔄 Forcing local PostgreSQL usage due to Supabase connectivity issues'
  );
  useSupabase = false;
} else {
  // Try to initialize Supabase client
  if (supabaseUrl && supabaseServiceKey) {
    try {
      supabase = createClient(supabaseUrl, supabaseServiceKey);
      useSupabase = true;
      console.log('✅ Using Supabase for seeding');
    } catch (error) {
      console.log(
        '⚠️ Supabase initialization failed, falling back to local PostgreSQL...'
      );
      useSupabase = false;
    }
  }
}

// Fallback to local PostgreSQL if Supabase is not available or failed
if (!useSupabase && databaseUrl) {
  try {
    pgClient = new Client({ connectionString: databaseUrl });
    await pgClient.connect();
    console.log('✅ Using local PostgreSQL for seeding');
  } catch (error) {
    console.error('❌ Failed to connect to local PostgreSQL:', error.message);
    process.exit(1);
  }
}

if (!supabase && !pgClient) {
  console.error('❌ No database connection available');
  console.error('Please ensure either:');
  console.error('1. SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are set, or');
  console.error('2. DATABASE_URL is set for local PostgreSQL');
  process.exit(1);
}

async function seedNotifications() {
  try {
    console.log('🔔 Starting notification seeding...');

    let users, bugs;

    // Get existing users
    if (useSupabase) {
      const { data, error } = await supabase
        .from('users')
        .select('id, username, full_name')
        .limit(5);
      if (error) throw error;
      users = data;
    } else {
      const result = await pgClient.query(
        'SELECT id, username, full_name FROM users LIMIT 5'
      );
      users = result.rows;
    }

    if (!users || users.length < 2) {
      console.error(
        '❌ Not enough users found. Please run seed-users.js first'
      );
      return;
    }

    // Get existing bugs
    if (useSupabase) {
      const { data, error } = await supabase
        .from('bugs')
        .select('id, title, reporter_id, assignee_id')
        .limit(5);
      if (error) throw error;
      bugs = data;
    } else {
      const result = await pgClient.query(
        'SELECT id, title, reporter_id, assignee_id FROM bugs LIMIT 5'
      );
      bugs = result.rows;
    }

    if (!bugs || bugs.length === 0) {
      console.error('❌ No bugs found. Please run seed-bugs.js first');
      return;
    }

    console.log(`📊 Found ${users.length} users and ${bugs.length} bugs`);

    // Clear existing notifications
    if (useSupabase) {
      const { error } = await supabase
        .from('notifications')
        .delete()
        .neq('id', '00000000-0000-0000-0000-000000000000');
      if (error)
        console.error('⚠️ Failed to clear existing notifications:', error);
      else console.log('🧹 Cleared existing notifications');
    } else {
      await pgClient.query('DELETE FROM notifications');
      console.log('🧹 Cleared existing notifications');
    }

    // Sample notifications data
    const notifications = [
      // Bug created notifications
      {
        user_id: users[0].id,
        bug_id: bugs[0].id,
        type: 'bug_created',
        title: 'Bug Created',
        message: `New bug created: "${bugs[0].title}"`,
        is_read: useSupabase ? false : 0,
        created_at: new Date(
          Date.now() - 7 * 24 * 60 * 60 * 1000
        ).toISOString(), // 7 days ago
      },
      // Bug assigned notifications
      {
        user_id: users[1].id,
        bug_id: bugs[0].id,
        type: 'bug_assigned',
        title: 'Bug Assigned to You',
        message: `${
          users[0].full_name || users[0].username
        } assigned you to bug: "${bugs[0].title}"`,
        is_read: useSupabase ? false : 0,
        created_at: new Date(
          Date.now() - 6 * 24 * 60 * 60 * 1000
        ).toISOString(), // 6 days ago
      },
      // Bug status changed notifications
      {
        user_id: users[0].id,
        bug_id: bugs[0].id,
        type: 'bug_status_changed',
        title: 'Bug Status Updated',
        message: `${
          users[1].full_name || users[1].username
        } changed status from "new" to "in_progress" for bug: "${
          bugs[0].title
        }"`,
        is_read: useSupabase ? true : 1,
        created_at: new Date(
          Date.now() - 5 * 24 * 60 * 60 * 1000
        ).toISOString(), // 5 days ago
      },
      // Bug commented notifications
      {
        user_id: users[0].id,
        bug_id: bugs[0].id,
        type: 'bug_commented',
        title: 'New Comment on Bug',
        message: `${
          users[1].full_name || users[1].username
        } commented on bug: "${bugs[0].title}"`,
        is_read: useSupabase ? false : 0,
        created_at: new Date(
          Date.now() - 4 * 24 * 60 * 60 * 1000
        ).toISOString(), // 4 days ago
      },
      // More notifications for different bugs
      {
        user_id: users[0].id,
        bug_id: bugs[1]?.id || bugs[0].id,
        type: 'bug_created',
        title: 'Bug Created',
        message: `New bug created: "${bugs[1]?.title || bugs[0].title}"`,
        is_read: useSupabase ? true : 1,
        created_at: new Date(
          Date.now() - 3 * 24 * 60 * 60 * 1000
        ).toISOString(), // 3 days ago
      },
      // Recent unread notification
      {
        user_id: users[0].id,
        bug_id: bugs[0].id,
        type: 'bug_commented',
        title: 'New Comment on Bug',
        message: `${
          users[1].full_name || users[1].username
        } added a new comment on bug: "${bugs[0].title}"`,
        is_read: useSupabase ? false : 0,
        created_at: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(), // 2 hours ago
      },
      // Very recent notification
      {
        user_id: users[0].id,
        bug_id: bugs[0].id,
        type: 'bug_status_changed',
        title: 'Bug Status Updated',
        message: `${
          users[1].full_name || users[1].username
        } changed status to "testing" for bug: "${bugs[0].title}"`,
        is_read: useSupabase ? false : 0,
        created_at: new Date(Date.now() - 30 * 60 * 1000).toISOString(), // 30 minutes ago
      },
    ];

    // Insert notifications
    let insertedNotifications;
    if (useSupabase) {
      const { data, error } = await supabase
        .from('notifications')
        .insert(notifications)
        .select();
      if (error) throw error;
      insertedNotifications = data;
    } else {
      // For PostgreSQL, we need to insert one by one to get the inserted data
      insertedNotifications = [];
      for (const notification of notifications) {
        const result = await pgClient.query(
          `INSERT INTO notifications (user_id, bug_id, type, title, message, is_read, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           RETURNING *`,
          [
            notification.user_id,
            notification.bug_id,
            notification.type,
            notification.title,
            notification.message,
            notification.is_read,
            notification.created_at,
          ]
        );
        insertedNotifications.push(result.rows[0]);
      }
    }

    console.log(
      `✅ Successfully seeded ${insertedNotifications.length} notifications`
    );

    // Log the created notifications
    console.log('\n📋 Created notifications:');
    insertedNotifications.forEach((notif, index) => {
      console.log(
        `${index + 1}. ${notif.type}: ${notif.title} (${
          notif.is_read ? 'read' : 'unread'
        })`
      );
    });

    // Test notification API endpoints
    console.log('\n🧪 Testing notification endpoints...');

    // Test unread count for first user
    let unreadCount;
    if (useSupabase) {
      const { count, error } = await supabase
        .from('notifications')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', users[0].id)
        .eq('is_read', false);
      if (error) throw error;
      unreadCount = count;
    } else {
      const result = await pgClient.query(
        'SELECT COUNT(*) as count FROM notifications WHERE user_id = $1 AND is_read = 0',
        [users[0].id]
      );
      unreadCount = parseInt(result.rows[0].count);
    }

    console.log(
      `✅ Unread count for ${users[0].username}: ${unreadCount || 0}`
    );

    // Test fetching notifications for first user
    let userNotifications;
    if (useSupabase) {
      const { data, error } = await supabase
        .from('notifications')
        .select('*')
        .eq('user_id', users[0].id)
        .order('created_at', { ascending: false })
        .limit(10);
      if (error) throw error;
      userNotifications = data;
    } else {
      const result = await pgClient.query(
        'SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 10',
        [users[0].id]
      );
      userNotifications = result.rows;
    }

    console.log(
      `✅ Fetched ${userNotifications?.length || 0} notifications for ${
        users[0].username
      }`
    );

    console.log('\n🎉 Notification seeding completed successfully!');
    console.log('\n📖 Next steps:');
    console.log('1. Start your development server: npm run dev');
    console.log('2. Login to the application');
    console.log('3. Check the notification dropdown in the header');
    console.log('4. Test marking notifications as read');
  } catch (error) {
    console.error('❌ Error seeding notifications:', error);
    process.exit(1);
  } finally {
    // Close PostgreSQL connection if used
    if (pgClient) {
      await pgClient.end();
      console.log('🔌 Closed PostgreSQL connection');
    }
  }
}

// Run the seeding function
seedNotifications();

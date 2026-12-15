/**
 * Check current state of permissions and roles tables
 */

const { config } = require('dotenv');
const { Client } = require('pg');

// Load environment variables
config();

async function checkDatabase() {
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
  });

  try {
    console.log('🔄 Connecting to database...');
    await client.connect();
    console.log('✅ Connected to database\n');

    // Check permissions table
    console.log('📊 Checking permissions table...');
    const permissionsCount = await client.query(
      'SELECT COUNT(*) as count FROM permissions'
    );
    console.log(
      `   Permissions count: ${permissionsCount.rows[0].count} permissions`
    );

    const permissionsSample = await client.query(
      'SELECT permission_id, name, category FROM permissions ORDER BY category, permission_id LIMIT 10'
    );
    console.log('   Sample permissions:');
    permissionsSample.rows.forEach((p) => {
      console.log(`   - ${p.permission_id} (${p.category}): ${p.name}`);
    });
    console.log('');

    // Check roles table structure
    console.log('📊 Checking roles table structure...');
    const rolesColumns = await client.query(`
      SELECT column_name, data_type 
      FROM information_schema.columns 
      WHERE table_name = 'roles'
      ORDER BY ordinal_position
    `);
    console.log('   Columns in roles table:');
    rolesColumns.rows.forEach((c) => {
      console.log(`   - ${c.column_name} (${c.data_type})`);
    });
    console.log('');

    // Check roles data
    console.log('📊 Checking roles data...');
    const rolesData = await client.query(`
      SELECT name, display_name, color, sort_order, is_system, permissions
      FROM roles 
      ORDER BY COALESCE(sort_order, 999), name
    `);
    console.log('   Current roles:');
    rolesData.rows.forEach((r) => {
      const systemBadge = r.is_system === 1 ? '(system)' : '(custom)';
      const color = r.color || 'no color';
      let permCount = 0;
      try {
        const perms = JSON.parse(r.permissions || '[]');
        permCount = perms.length;
      } catch (e) {
        permCount = 0;
      }
      console.log(
        `   - ${r.name}: ${r.display_name} ${systemBadge} - ${permCount} permissions - ${color}`
      );
    });
    console.log('');

    // Check QA role specifically
    console.log('🔍 Checking QA role permissions...');
    const qaRole = await client.query(`
      SELECT permissions FROM roles WHERE name = 'qa'
    `);
    if (qaRole.rows.length > 0) {
      const permissions = JSON.parse(qaRole.rows[0].permissions);
      console.log(`   QA role has ${permissions.length} permissions:`);

      // Check for specific permissions
      const hasSettingsView = permissions.includes('settings.view');
      const hasBugsView = permissions.includes('bugs.view');
      const hasReportsView = permissions.includes('reports.view');

      console.log(`   ✅ settings.view: ${hasSettingsView ? 'YES' : 'NO'}`);
      console.log(`   ✅ bugs.view: ${hasBugsView ? 'YES' : 'NO'}`);
      console.log(`   ✅ reports.view: ${hasReportsView ? 'YES' : 'NO'}`);

      console.log('\n   Full permissions list:');
      permissions.forEach((p, i) => {
        if (i % 3 === 0) console.log(''); // New line every 3 permissions
        process.stdout.write(`   ${p.padEnd(25)}`);
      });
      console.log('\n');
    }

    console.log('✅ Database check complete!');
  } catch (error) {
    console.error('❌ Check failed:', error);
    if (error instanceof Error) {
      console.error('Error message:', error.message);
    }
  } finally {
    await client.end();
    console.log('🔌 Database connection closed');
  }
}

checkDatabase();

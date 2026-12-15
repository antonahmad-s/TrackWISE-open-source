const { Pool } = require('pg');

async function checkRolesTable() {
  const pool = new Pool({
    connectionString:
      process.env.DATABASE_URL ||
      'postgresql://postgres:YOUR_PASSWORD@localhost:5432/bugtrackpro',
  });

  try {
    console.log('=== ROLES TABLE ===\n');
    const rolesResult = await pool.query(
      'SELECT id, name, display_name FROM roles ORDER BY sort_order'
    );
    console.log('Roles in database:');
    rolesResult.rows.forEach((role) => {
      console.log(`  - ${role.name} (${role.display_name})`);
    });

    console.log('\n=== USERS TABLE ===\n');
    const usersResult = await pool.query(
      'SELECT id, username, email, role FROM users'
    );
    console.log(`Total users: ${usersResult.rows.length}\n`);

    const roleGroups = {};
    usersResult.rows.forEach((user) => {
      if (!roleGroups[user.role]) {
        roleGroups[user.role] = [];
      }
      roleGroups[user.role].push(user);
    });

    console.log('Users by role:');
    Object.keys(roleGroups).forEach((role) => {
      console.log(`\n${role}: (${roleGroups[role].length} users)`);
      roleGroups[role].forEach((user) => {
        console.log(`  - ${user.username} (${user.email})`);
      });
    });

    console.log('\n=== CHECKING FOR MISMATCHES ===\n');
    const roleNames = rolesResult.rows.map((r) => r.name);
    const userRoles = [...new Set(usersResult.rows.map((u) => u.role))];

    const invalidRoles = userRoles.filter((ur) => !roleNames.includes(ur));

    if (invalidRoles.length > 0) {
      console.log(
        `❌ Found users with roles not in roles table: ${invalidRoles.join(
          ', '
        )}`
      );
    } else {
      console.log('✅ All user roles exist in roles table');
    }
  } catch (error) {
    console.error('Error:', error);
  } finally {
    await pool.end();
  }
}

checkRolesTable();

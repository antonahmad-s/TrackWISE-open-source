const { Pool } = require('pg');

async function deleteInvalidRoles() {
  const pool = new Pool({
    connectionString:
      process.env.DATABASE_URL ||
      'postgresql://postgres:YOUR_PASSWORD@localhost:5432/bugtrackpro',
  });

  try {
    console.log('Checking for invalid roles in roles table...\n');

    // Valid system roles according to role enum
    const validSystemRoles = [
      'superadmin',
      'admin',
      'qa',
      'be',
      'fe',
      'mobile',
      'pm',
    ];

    // Get all roles
    const result = await pool.query(
      'SELECT id, name, display_name, is_system FROM roles'
    );
    console.log(`Total roles: ${result.rows.length}\n`);

    result.rows.forEach((role) => {
      const status = validSystemRoles.includes(role.name) ? '✅' : '❌';
      console.log(
        `${status} ${role.name} (${role.display_name}) - ${
          role.is_system ? 'System' : 'Custom'
        }`
      );
    });

    // Find invalid roles (not in valid enum list)
    const invalidRoles = result.rows.filter(
      (role) => !validSystemRoles.includes(role.name)
    );

    if (invalidRoles.length > 0) {
      console.log(
        `\n⚠️  Found ${invalidRoles.length} invalid roles (not in role enum):\n`
      );

      for (const role of invalidRoles) {
        console.log(`  Deleting: ${role.name} (${role.display_name})`);

        try {
          // Delete the role directly (skip user check since we can't query with invalid enum)
          await pool.query('DELETE FROM roles WHERE id = $1', [role.id]);
          console.log(`    ✅ Deleted successfully\n`);
        } catch (error) {
          console.log(`    ❌ Failed to delete: ${error.message}\n`);
        }
      }
    } else {
      console.log('\n✅ All roles are valid');
    }
  } catch (error) {
    console.error('Error:', error);
  } finally {
    await pool.end();
  }
}

deleteInvalidRoles();

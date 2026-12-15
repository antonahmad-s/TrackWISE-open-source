const { Pool } = require('pg');

async function fixInvalidRoles() {
  // Connect to database
  const pool = new Pool({
    connectionString:
      process.env.DATABASE_URL ||
      'postgresql://postgres:YOUR_PASSWORD@localhost:5432/trackwise',
  });

  console.log('Checking for users with invalid roles...\n');

  try {
    // Get all users - using raw query to avoid enum validation
    const result = await pool.query(
      'SELECT id, username, email, role FROM users'
    );
    const allUsers = result.rows;

    console.log(`Total users: ${allUsers.length}\n`);

    const validRoles = [
      'superadmin',
      'admin',
      'qa',
      'be',
      'fe',
      'mobile',
      'pm',
    ];
    const invalidUsers = allUsers.filter((u) => !validRoles.includes(u.role));

    if (invalidUsers.length === 0) {
      console.log('✅ All users have valid roles!');
    } else {
      console.log(
        `❌ Found ${invalidUsers.length} users with invalid roles:\n`
      );

      for (const user of invalidUsers) {
        console.log(`  - ID: ${user.id}`);
        console.log(`    Username: ${user.username}`);
        console.log(`    Email: ${user.email}`);
        console.log(`    Invalid Role: "${user.role}"`);

        // Fix by setting to 'qa' (default role)
        await pool.query('UPDATE users SET role = $1 WHERE id = $2', [
          'qa',
          user.id,
        ]);
        console.log(`    ✅ Fixed: Updated role to "qa"\n`);
      }

      console.log(`\n✅ Fixed ${invalidUsers.length} users with invalid roles`);
    }
  } catch (error) {
    console.error('Error:', error);
  } finally {
    await pool.end();
  }
}

fixInvalidRoles();

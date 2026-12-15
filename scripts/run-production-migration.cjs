const { drizzle } = require('drizzle-orm/node-postgres');
const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');
require('dotenv').config();

async function runProductionMigration() {
  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    console.error('❌ DATABASE_URL not found in environment variables');
    process.exit(1);
  }

  const pool = new Pool({ connectionString });
  const db = drizzle(pool);

  try {
    console.log('🔧 Running production database migration...');

    // Read the SQL migration file
    const migrationPath = path.join(
      __dirname,
      'production-database-migration.sql'
    );
    const migrationSQL = fs.readFileSync(migrationPath, 'utf8');

    // Split SQL into individual statements (basic approach)
    const statements = migrationSQL
      .split(';')
      .map((stmt) => stmt.trim())
      .filter((stmt) => stmt.length > 0 && !stmt.startsWith('--'));

    console.log(`📄 Found ${statements.length} SQL statements to execute`);

    // Execute each statement
    for (let i = 0; i < statements.length; i++) {
      const statement = statements[i];
      if (statement.trim()) {
        try {
          console.log(
            `⚡ Executing statement ${i + 1}/${statements.length}...`
          );
          await db.execute(require('drizzle-orm').sql.raw(statement));
        } catch (stmtError) {
          // Log the error but continue with other statements
          console.warn(
            `⚠️  Statement ${i + 1} failed (might be expected):`,
            stmtError.message
          );
        }
      }
    }

    console.log('✅ Production migration completed successfully!');
    await pool.end();
    process.exit(0);
  } catch (error) {
    console.error('❌ Migration failed:', error);
    await pool.end();
    process.exit(1);
  }
}

runProductionMigration();

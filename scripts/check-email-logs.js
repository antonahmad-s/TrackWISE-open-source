import 'dotenv/config';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { sql } from 'drizzle-orm';

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL must be set');
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

const db = drizzle(pool);

async function checkEmailLogsTable() {
  try {
    const result = await db.execute(sql`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = 'email_logs'
    `);

    console.log('Email logs table exists:', result.rows.length > 0);

    if (result.rows.length > 0) {
      // Check if the table has the expected columns
      const columnsResult = await db.execute(sql`
        SELECT column_name, data_type, is_nullable
        FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'email_logs'
        ORDER BY ordinal_position
      `);

      console.log('Email logs table columns:');
      columnsResult.rows.forEach((col) => {
        console.log(
          `  ${col.column_name}: ${col.data_type} ${
            col.is_nullable === 'YES' ? '(nullable)' : '(not null)'
          }`
        );
      });
    }

    await pool.end();
    process.exit(0);
  } catch (error) {
    console.error('Error checking database:', error);
    await pool.end();
    process.exit(1);
  }
}

checkEmailLogsTable();

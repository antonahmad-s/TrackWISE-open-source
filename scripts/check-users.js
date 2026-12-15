import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const db = drizzle(pool);

async function checkUsers() {
  try {
    const result = await db.execute(
      sql`SELECT id, username, email, role FROM users LIMIT 5`
    );
    console.log('Users in database:', result.rows);
  } catch (e) {
    console.error(e);
  } finally {
    await pool.end();
  }
}

checkUsers();

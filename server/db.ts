import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from '../shared/schema';
import dotenv from 'dotenv';

// Load environment variables if not already loaded
if (!process.env.DATABASE_URL) {
  dotenv.config();
}

if (!process.env.DATABASE_URL) {
  throw new Error(
    'DATABASE_URL must be set. Did you forget to provision a database?'
  );
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

export const db = drizzle(pool, {
  schema,
  casing: 'snake_case', // Map camelCase TS properties to snake_case DB columns
});

// Set timezone to Asia/Jakarta (WIB - UTC+7)
pool.on('connect', (client) => {
  client.query("SET TIME ZONE 'Asia/Jakarta'");
});

// Test connection and create tables if needed
pool.query('SELECT NOW()', (err, res) => {
  if (err) {
    console.error('❌ Database connection error:', err);
  } else {
    // Database connected successfully
  }
});

export { pool };

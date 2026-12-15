const { drizzle } = require('drizzle-orm/node-postgres');
const { Pool } = require('pg');
const { sql } = require('drizzle-orm');
require('dotenv').config();

async function runMigration() {
  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    console.error('❌ DATABASE_URL not found in environment variables');
    process.exit(1);
  }

  const pool = new Pool({ connectionString });
  const db = drizzle(pool);

  try {
    console.log('🔧 Running migration...');

    // Create parameter_type enum
    await db.execute(sql`
      DO $$ BEGIN
        CREATE TYPE parameter_type AS ENUM('select', 'text', 'textarea', 'multiselect');
      EXCEPTION
        WHEN duplicate_object THEN null;
      END $$;
    `);
    console.log('✓ Created parameter_type enum');

    // Create bug_parameters table
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS bug_parameters (
        id varchar(36) PRIMARY KEY DEFAULT gen_random_uuid(),
        field text NOT NULL,
        field_label text NOT NULL,
        type parameter_type DEFAULT 'text'::parameter_type NOT NULL,
        options text[],
        required integer DEFAULT 0 NOT NULL,
        placeholder text,
        help_text text,
        "order" integer DEFAULT 100 NOT NULL,
        is_active integer DEFAULT 1 NOT NULL,
        is_system_field integer DEFAULT 0 NOT NULL,
        created_at timestamp DEFAULT now() NOT NULL,
        updated_at timestamp DEFAULT now() NOT NULL,
        CONSTRAINT bug_parameters_field_unique UNIQUE(field)
      );
    `);
    console.log('✓ Created bug_parameters table');

    // Migrate server data to service if server column exists
    await db.execute(sql`
      DO $$
      BEGIN
        IF EXISTS (
          SELECT 1 
          FROM information_schema.columns 
          WHERE table_name = 'bugs' AND column_name = 'server'
        ) THEN
          -- First, alter service column to text if it's still an enum
          ALTER TABLE bugs ALTER COLUMN service TYPE text;
          
          -- Update service column with server data, converting enum to text
          UPDATE bugs 
          SET service = COALESCE(NULLIF(service, ''), server::text)
          WHERE server IS NOT NULL;
          
          -- Drop the server column
          ALTER TABLE bugs DROP COLUMN IF EXISTS server;
          
          -- Drop the server enum type
          DROP TYPE IF EXISTS server;
          
          RAISE NOTICE 'Server column migrated and dropped successfully';
        END IF;
      END $$;
    `);
    console.log('✓ Migrated server data to service');

    // Add custom_fields column to bugs table
    await db.execute(sql`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 
          FROM information_schema.columns 
          WHERE table_name = 'bugs' AND column_name = 'custom_fields'
        ) THEN
          ALTER TABLE bugs ADD COLUMN custom_fields TEXT DEFAULT '{}'::text;
          COMMENT ON COLUMN bugs.custom_fields IS 'JSON string storing custom/dynamic parameter values defined by users';
          RAISE NOTICE 'custom_fields column added successfully';
        END IF;
      END $$;
    `);
    console.log('✓ Added custom_fields column to bugs table');

    console.log('✅ Migration completed successfully!');
    await pool.end();
    process.exit(0);
  } catch (error) {
    console.error('❌ Migration failed:', error);
    await pool.end();
    process.exit(1);
  }
}

runMigration();

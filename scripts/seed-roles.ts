// Seed initial roles into database
import 'dotenv/config';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { roles } from './shared/schema';

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  console.error('❌ DATABASE_URL not found in environment variables');
  process.exit(1);
}

const pool = new Pool({
  connectionString,
});
const db = drizzle(pool);

const initialRoles = [
  {
    name: 'superadmin',
    displayName: 'Super Admin',
    description: 'Full system access with all permissions',
    permissions: JSON.stringify({
      viewBugs: true,
      createBugs: true,
      editBugs: true,
      deleteBugs: true,
      manageUsers: true,
      manageSettings: true,
      viewReports: true,
      exportData: true,
    }),
    isSystem: 1,
  },
  {
    name: 'admin',
    displayName: 'Admin',
    description: 'Administrative access with user management',
    permissions: JSON.stringify({
      viewBugs: true,
      createBugs: true,
      editBugs: true,
      deleteBugs: true,
      manageUsers: true,
      manageSettings: true,
      viewReports: true,
      exportData: true,
    }),
    isSystem: 1,
  },
  {
    name: 'qa',
    displayName: 'QA Tester',
    description: 'Quality assurance testing and bug reporting',
    permissions: JSON.stringify({
      viewBugs: true,
      createBugs: true,
      editBugs: true,
      deleteBugs: false,
      manageUsers: false,
      manageSettings: false,
      viewReports: true,
      exportData: true,
    }),
    isSystem: 0,
  },
  {
    name: 'be',
    displayName: 'Backend Developer',
    description: 'Backend development team member',
    permissions: JSON.stringify({
      viewBugs: true,
      createBugs: true,
      editBugs: true,
      deleteBugs: false,
      manageUsers: false,
      manageSettings: false,
      viewReports: true,
      exportData: false,
    }),
    isSystem: 0,
  },
  {
    name: 'fe',
    displayName: 'Frontend Developer',
    description: 'Frontend development team member',
    permissions: JSON.stringify({
      viewBugs: true,
      createBugs: true,
      editBugs: true,
      deleteBugs: false,
      manageUsers: false,
      manageSettings: false,
      viewReports: true,
      exportData: false,
    }),
    isSystem: 0,
  },
  {
    name: 'mobile',
    displayName: 'Mobile Developer',
    description: 'Mobile development team member',
    permissions: JSON.stringify({
      viewBugs: true,
      createBugs: true,
      editBugs: true,
      deleteBugs: false,
      manageUsers: false,
      manageSettings: false,
      viewReports: true,
      exportData: false,
    }),
    isSystem: 0,
  },
  {
    name: 'pm',
    displayName: 'Project Manager',
    description: 'Project management with read-only access',
    permissions: JSON.stringify({
      viewBugs: true,
      createBugs: false,
      editBugs: false,
      deleteBugs: false,
      manageUsers: false,
      manageSettings: false,
      viewReports: true,
      exportData: true,
    }),
    isSystem: 0,
  },
];

async function seedRoles() {
  try {
    console.log('🌱 Seeding roles...');

    // Check if roles already exist
    const existingRoles = await db.select().from(roles);

    if (existingRoles.length > 0) {
      console.log('✅ Roles already seeded, skipping...');
      await pool.end();
      process.exit(0);
    }

    // Insert roles
    for (const role of initialRoles) {
      await db.insert(roles).values(role);
      console.log(`✅ Created role: ${role.displayName}`);
    }

    console.log('🎉 All roles seeded successfully!');
    await pool.end();
    process.exit(0);
  } catch (error) {
    console.error('❌ Error seeding roles:', error);
    await pool.end();
    process.exit(1);
  }
}

seedRoles();

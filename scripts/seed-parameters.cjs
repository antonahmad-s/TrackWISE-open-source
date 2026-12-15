const { Pool } = require('pg');
require('dotenv').config();

const defaultParameters = [
  {
    field: 'service',
    fieldLabel: 'Service Type',
    type: 'select',
    options: ['BE', 'FE', 'Mobile'],
    required: 1,
    placeholder: 'Select service type',
    helpText: 'Choose the service this bug belongs to',
    order: 1,
  },
  {
    field: 'projectName',
    fieldLabel: 'Project Name',
    type: 'select',
    options: [
      'Mobile Banking App',
      'Web Portal',
      'Payment Gateway',
      'Admin Dashboard',
      'Customer Portal',
      'API Services',
      'Mobile iOS App',
      'Mobile Android App',
    ],
    required: 1,
    placeholder: 'Select project',
    helpText: 'Choose the project this bug belongs to',
    order: 2,
  },
  {
    field: 'browser',
    fieldLabel: 'Browser',
    type: 'select',
    options: ['Chrome', 'Firefox', 'Safari', 'Edge', 'Other'],
    required: 0,
    placeholder: 'Select browser',
    helpText: 'Browser where the bug was found (if applicable)',
    order: 3,
  },
  {
    field: 'version',
    fieldLabel: 'App Version',
    type: 'text',
    options: null,
    required: 0,
    placeholder: 'e.g., 1.2.3',
    helpText: 'Application version where the bug was found',
    order: 4,
  },
];

async function seedParameters() {
  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    console.error('❌ DATABASE_URL not found in environment variables');
    process.exit(1);
  }

  const pool = new Pool({ connectionString });

  try {
    console.log('🌱 Seeding bug parameters...');

    for (const param of defaultParameters) {
      try {
        const query = `
          INSERT INTO bug_parameters (field, field_label, type, options, required, placeholder, help_text, "order", is_active, is_system_field)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 1, 0)
          ON CONFLICT (field) DO NOTHING
        `;
        await pool.query(query, [
          param.field,
          param.fieldLabel,
          param.type,
          param.options,
          param.required,
          param.placeholder,
          param.helpText,
          param.order,
        ]);
        console.log(`✓ Added parameter: ${param.fieldLabel}`);
      } catch (error) {
        console.log(`⚠ Error adding ${param.fieldLabel}:`, error.message);
      }
    }

    console.log('✅ Bug parameters seeded successfully!');
    await pool.end();
    process.exit(0);
  } catch (error) {
    console.error('❌ Error seeding parameters:', error);
    await pool.end();
    process.exit(1);
  }
}

seedParameters();

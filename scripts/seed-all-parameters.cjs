const { Pool } = require('pg');
require('dotenv').config();

const allParameters = [
  // Status options
  {
    field: 'status',
    fieldLabel: 'Status',
    type: 'select',
    options: [
      'Open',
      'Feedback',
      'Testing',
      'Dev Done',
      'Need Discussion',
      'Reject',
      'In Progress',
      'Improvement',
      'Duplicate',
      "Can't Reproduce",
      "Won't Fix",
      'Done',
    ],
    required: 1,
    placeholder: 'Select status',
    helpText: 'Current status of the bug',
    order: 1,
    isSystemField: 1, // System field cannot be deleted
  },
  // Priority options
  {
    field: 'priority',
    fieldLabel: 'Priority',
    type: 'select',
    options: ['critical', 'high', 'medium', 'low'],
    required: 1,
    placeholder: 'Select priority',
    helpText: 'Priority level of the bug',
    order: 2,
    isSystemField: 1,
  },
  // Severity options
  {
    field: 'severity',
    fieldLabel: 'Severity',
    type: 'select',
    options: ['critical', 'major', 'minor', 'trivial'],
    required: 1,
    placeholder: 'Select severity',
    helpText: 'Severity level of the bug',
    order: 3,
    isSystemField: 1,
  },
  // Environment options
  {
    field: 'environment',
    fieldLabel: 'Environment',
    type: 'select',
    options: ['staging', 'uat', 'production'],
    required: 1,
    placeholder: 'Select environment',
    helpText: 'Environment where the bug was found',
    order: 4,
    isSystemField: 1,
  },
  // Service Type options (user can modify)
  {
    field: 'service',
    fieldLabel: 'Service Type',
    type: 'select',
    options: ['BE', 'FE', 'Mobile'],
    required: 1,
    placeholder: 'Select service type',
    helpText: 'Choose the service this bug belongs to',
    order: 5,
    isSystemField: 0, // Can be modified by admin
  },
  // Project Name options (user can modify)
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
    order: 6,
    isSystemField: 0,
  },
  // Browser options (optional, user can modify)
  {
    field: 'browser',
    fieldLabel: 'Browser',
    type: 'select',
    options: ['Chrome', 'Firefox', 'Safari', 'Edge', 'Other'],
    required: 0,
    placeholder: 'Select browser',
    helpText: 'Browser where the bug was found (if applicable)',
    order: 7,
    isSystemField: 0,
  },
  // Version field (text input, optional)
  {
    field: 'version',
    fieldLabel: 'App Version',
    type: 'text',
    options: null,
    required: 0,
    placeholder: 'e.g., 1.2.3',
    helpText: 'Application version where the bug was found',
    order: 8,
    isSystemField: 0,
  },
];

async function seedAllParameters() {
  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    console.error('❌ DATABASE_URL not found in environment variables');
    process.exit(1);
  }

  const pool = new Pool({ connectionString });

  try {
    console.log('🌱 Seeding all bug parameters...\n');

    for (const param of allParameters) {
      try {
        // Check if parameter exists
        const checkQuery = 'SELECT id FROM bug_parameters WHERE field = $1';
        const existing = await pool.query(checkQuery, [param.field]);

        if (existing.rows.length > 0) {
          // Update existing parameter
          const updateQuery = `
            UPDATE bug_parameters 
            SET field_label = $1, 
                type = $2, 
                options = $3, 
                required = $4, 
                placeholder = $5, 
                help_text = $6, 
                "order" = $7,
                is_system_field = $8,
                updated_at = NOW()
            WHERE field = $9
          `;
          await pool.query(updateQuery, [
            param.fieldLabel,
            param.type,
            param.options,
            param.required,
            param.placeholder,
            param.helpText,
            param.order,
            param.isSystemField,
            param.field,
          ]);
          console.log(`✓ Updated parameter: ${param.fieldLabel}`);
        } else {
          // Insert new parameter
          const insertQuery = `
            INSERT INTO bug_parameters (
              field, field_label, type, options, required, 
              placeholder, help_text, "order", is_active, is_system_field
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 1, $9)
          `;
          await pool.query(insertQuery, [
            param.field,
            param.fieldLabel,
            param.type,
            param.options,
            param.required,
            param.placeholder,
            param.helpText,
            param.order,
            param.isSystemField,
          ]);
          console.log(`✓ Added parameter: ${param.fieldLabel}`);
        }
      } catch (error) {
        console.log(`⚠ Error processing ${param.fieldLabel}:`, error.message);
      }
    }

    console.log('\n✅ All bug parameters seeded successfully!');
    console.log('\n📋 Summary:');
    console.log(
      '  - System Fields (cannot be deleted): status, priority, severity, environment'
    );
    console.log(
      '  - User Fields (can be modified): service, projectName, browser, version'
    );

    await pool.end();
    process.exit(0);
  } catch (error) {
    console.error('❌ Error seeding parameters:', error);
    await pool.end();
    process.exit(1);
  }
}

seedAllParameters();

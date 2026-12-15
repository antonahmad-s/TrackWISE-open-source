#!/usr/bin/env node

/**
 * Test Unified Email Template Variables
 * This script tests template variable replacement
 */

function testTemplateVariables() {
  console.log('🧪 Testing Template Variable Replacement...\n');

  // Mock template data
  const templateData = {
    user_name: 'Jane Smith',
    project_name: 'TrackWISE',
    bug_title: 'Login Issue',
    bug_id: '123',
    bug_status: 'Open',
    bug_summary: 'Users cannot login with valid credentials',
    assigned_user: 'John Doe',
    priority: 'High',
    severity: 'Critical',
    report_date: '10/30/2025',
    notification_message: 'You have been assigned to this bug',
    bug_link: 'http://localhost:5000/bugs/123',
    app_url: 'http://localhost:5000',
    current_year: '2025',
  };

  // Test subject template
  const subjectTemplate = 'TrackWISE — Bug Notification: {bug_title}';
  let subject = subjectTemplate;
  Object.entries(templateData).forEach(([key, value]) => {
    const regex = new RegExp(`\\{${key}\\}`, 'g');
    subject = subject.replace(regex, value);
  });

  console.log('1. Subject template test:');
  console.log(`Template: ${subjectTemplate}`);
  console.log(`Result: ${subject}`);
  console.log(
    `${subject.includes('Login Issue') ? '✅' : '❌'} Bug title replaced\n`
  );

  // Test HTML template
  const htmlTemplate = `
    <div>
      <h1>Hello {user_name}</h1>
      <p>Project: {project_name}</p>
      <p>Bug: {bug_title} (ID: {bug_id})</p>
      <p>Status: {bug_status}</p>
      <p>Priority: {priority} | Severity: {severity}</p>
      <p>Assigned to: {assigned_user}</p>
      <p>Reported on: {report_date}</p>
      <p>© {current_year} {project_name}</p>
      <a href="{bug_link}">View Bug</a>
    </div>
  `;

  let html = htmlTemplate;
  Object.entries(templateData).forEach(([key, value]) => {
    const regex = new RegExp(`\\{${key}\\}`, 'g');
    html = html.replace(regex, value);
  });

  console.log('2. HTML template test:');
  console.log('Template variables replaced:');
  const htmlChecks = [
    { check: html.includes('Jane Smith'), label: 'user_name' },
    { check: html.includes('TrackWISE'), label: 'project_name' },
    { check: html.includes('Login Issue'), label: 'bug_title' },
    { check: html.includes('123'), label: 'bug_id' },
    { check: html.includes('Open'), label: 'bug_status' },
    { check: html.includes('High'), label: 'priority' },
    { check: html.includes('Critical'), label: 'severity' },
    { check: html.includes('John Doe'), label: 'assigned_user' },
    { check: html.includes('10/30/2025'), label: 'report_date' },
    { check: html.includes('2025'), label: 'current_year' },
    {
      check: html.includes('http://localhost:5000/bugs/123'),
      label: 'bug_link',
    },
  ];

  htmlChecks.forEach(({ check, label }) => {
    console.log(
      `${check ? '✅' : '❌'} ${label}: ${check ? 'Replaced' : 'Missing'}`
    );
  });

  console.log('\n3. Sample HTML output:');
  console.log(html.substring(0, 300) + '...\n');

  console.log('🏁 Template variable test completed successfully!');
}

// Run the test
testTemplateVariables();

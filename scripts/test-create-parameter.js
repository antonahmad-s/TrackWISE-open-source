// Test parameter creation API
// Run with: node test-create-parameter.js

const http = require('http');

const testData = {
  field: 'testField',
  fieldLabel: 'Test Field',
  type: 'select',
  options: ['Option1', 'Option2', 'Option3'],
  required: 0,
  placeholder: 'Select option',
  helpText: 'This is a test field',
  order: 100,
};

const options = {
  hostname: 'localhost',
  port: 5000,
  path: '/api/parameters',
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    Cookie: '', // Add session cookie here if needed
  },
};

const req = http.request(options, (res) => {
  console.log('✅ Status Code:', res.statusCode);
  console.log('📋 Headers:', JSON.stringify(res.headers, null, 2));

  let data = '';
  res.on('data', (chunk) => {
    data += chunk;
  });

  res.on('end', () => {
    console.log('\n📦 Response Body:');
    try {
      const json = JSON.parse(data);
      console.log(JSON.stringify(json, null, 2));

      if (json.success) {
        console.log('\n✅ Parameter created successfully!');
      } else {
        console.log('\n❌ Failed to create parameter:', json.message);
      }
    } catch (e) {
      console.log('❌ Invalid JSON response:');
      console.log(data);
    }
  });
});

req.on('error', (e) => {
  console.error('❌ Request failed:', e.message);
});

console.log('🚀 Sending POST request to create parameter...');
console.log('📝 Test data:', JSON.stringify(testData, null, 2));
req.write(JSON.stringify(testData));
req.end();

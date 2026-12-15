// Quick test for /api/auth/refresh endpoint
const http = require('http');

const options = {
  hostname: 'localhost',
  port: 5000,
  path: '/api/auth/refresh',
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
  },
};

const req = http.request(options, (res) => {
  console.log('Status Code:', res.statusCode);
  console.log('Headers:', JSON.stringify(res.headers, null, 2));

  let data = '';
  res.on('data', (chunk) => {
    data += chunk;
  });

  res.on('end', () => {
    console.log('\nResponse Body:');
    console.log(data);

    try {
      const json = JSON.parse(data);
      console.log('\n✅ Valid JSON response:', json);
    } catch (e) {
      console.log('\n❌ Invalid JSON! Got HTML instead:');
      console.log(data.substring(0, 200));
    }
  });
});

req.on('error', (e) => {
  console.error('❌ Request failed:', e.message);
});

req.end();

const http = require('http');

const options = {
  hostname: 'localhost',
  port: 5000,
  path: '/api/roles',
  method: 'GET',
  headers: {
    'Content-Type': 'application/json'
  }
};

const req = http.request(options, (res) => {
  let data = '';

  res.on('data', (chunk) => {
    data += chunk;
  });

  res.on('end', () => {
    console.log('Status:', res.statusCode);
    console.log('Response:');
    try {
      const json = JSON.parse(data);
      console.log(JSON.stringify(json, null, 2));
      
      if (json.data) {
        console.log('\n=== ROLES COUNT:', json.data.length);
        if (json.data.length > 0) {
          console.log('\n=== FIRST ROLE:');
          console.log(JSON.stringify(json.data[0], null, 2));
        }
      }
    } catch (e) {
      console.log(data);
    }
  });
});

req.on('error', (error) => {
  console.error('Error:', error.message);
});

req.end();

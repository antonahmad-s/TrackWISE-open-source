// generate-jwt-secret.js
// Generate secure random JWT secret

import crypto from 'crypto';

// Generate 64 bytes (512 bits) random secret
const secret = crypto.randomBytes(64).toString('base64');

console.log('🔐 Generated JWT Secret:');
console.log('');
console.log(secret);
console.log('');
console.log('📋 To use this secret, run:');
console.log('');
console.log('npx wrangler secret put JWT_SECRET --name trackwise-backend');
console.log('');
console.log('Then paste the secret above when prompted.');

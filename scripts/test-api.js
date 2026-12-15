import http from 'http';

function makeRequest(options, data = null) {
  return new Promise((resolve, reject) => {
    const req = http.request(options, (res) => {
      let body = '';
      res.on('data', (chunk) => (body += chunk));
      res.on('end', () => {
        try {
          const response = JSON.parse(body);
          resolve({ status: res.statusCode, data: response });
        } catch (e) {
          resolve({ status: res.statusCode, data: body });
        }
      });
    });

    req.on('error', reject);

    if (data) {
      req.write(JSON.stringify(data));
    }
    req.end();
  });
}

async function testAPI() {
  try {
    console.log('🧪 Testing API endpoints...\n');

    // Test 1: Get users
    console.log('1. Fetching users...');
    const usersResponse = await makeRequest({
      hostname: 'localhost',
      port: 5000,
      path: '/api/admin/users',
      method: 'GET',
    });

    if (usersResponse.status !== 200) {
      console.log(
        '❌ Failed to fetch users:',
        usersResponse.status,
        usersResponse.data
      );
      return;
    }

    const users = usersResponse.data;
    console.log('✅ Found', users.length, 'users');

    if (users.length === 0) {
      console.log('❌ No users to test with');
      return;
    }

    const testUser = users[0];
    console.log(
      '📋 Testing with user:',
      testUser.username,
      '(ID:',
      testUser.id + ')'
    );

    // Test 2: Update user with Telegram data
    console.log('\n2. Updating user with Telegram data...');
    const updateData = {
      telegramUsername: 'testuser123',
      telegramNotificationsEnabled: true,
    };

    const updateResponse = await makeRequest(
      {
        hostname: 'localhost',
        port: 5000,
        path: `/api/admin/users/${testUser.id}`,
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
      },
      updateData
    );

    if (updateResponse.status !== 200) {
      console.log(
        '❌ Failed to update user:',
        updateResponse.status,
        updateResponse.data
      );
      return;
    }

    const updatedUser = updateResponse.data;
    console.log('✅ Update successful!');
    console.log('📱 Telegram username:', updatedUser.telegram_username);
    console.log(
      '🔔 Telegram notifications:',
      updatedUser.telegram_notifications_enabled
    );

    // Test 3: Verify the update persisted
    console.log('\n3. Verifying data persistence...');
    const verifyResponse = await makeRequest({
      hostname: 'localhost',
      port: 5000,
      path: '/api/admin/users',
      method: 'GET',
    });

    if (verifyResponse.status !== 200) {
      console.log(
        '❌ Failed to verify update:',
        verifyResponse.status,
        verifyResponse.data
      );
      return;
    }

    const verifiedUsers = verifyResponse.data;
    const verifiedUser = verifiedUsers.find((u) => u.id === testUser.id);

    if (
      verifiedUser.telegram_username === 'testuser123' &&
      verifiedUser.telegram_notifications_enabled === true
    ) {
      console.log('✅ Data persistence verified!');
      console.log('🎉 All tests passed! Telegram integration is working.');
    } else {
      console.log('❌ Data persistence failed!');
      console.log(
        'Expected: telegram_username=testuser123, notifications=true'
      );
      console.log(
        'Actual:',
        verifiedUser.telegram_username,
        verifiedUser.telegram_notifications_enabled
      );
    }
  } catch (error) {
    console.log('❌ Test failed with error:', error.message);
  }
}

testAPI();

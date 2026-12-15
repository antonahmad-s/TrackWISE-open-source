import fetch from 'node-fetch';

async function testAPI() {
  try {
    console.log('🧪 Testing API endpoints...\n');

    // Test 1: Get users
    console.log('1. Fetching users...');
    const usersRes = await fetch('http://localhost:5000/api/admin/users');
    const users = await usersRes.json();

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
    const updateRes = await fetch(
      `http://localhost:5000/api/admin/users/${testUser.id}`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          telegramUsername: 'testuser123',
          telegramNotificationsEnabled: true,
        }),
      }
    );

    if (!updateRes.ok) {
      console.log('❌ Failed to update user:', updateRes.status);
      return;
    }

    const updatedUser = await updateRes.json();
    console.log('✅ Update successful!');
    console.log('📱 Telegram username:', updatedUser.telegram_username);
    console.log(
      '🔔 Telegram notifications:',
      updatedUser.telegram_notifications_enabled
    );

    // Test 3: Verify persistence
    console.log('\n3. Verifying data persistence...');
    const verifyRes = await fetch('http://localhost:5000/api/admin/users');
    const verifiedUsers = await verifyRes.json();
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
    console.log('❌ Test failed:', error.message);
  }
}

testAPI();

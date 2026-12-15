import { dbStorage } from './server/storage-db.ts';

async function testTelegramFields() {
  try {
    console.log('Testing Telegram fields in database...');

    const users = await dbStorage.getAllUsers();
    console.log('Users found:', users.length);

    if (users.length > 0) {
      const user = users[0];
      console.log('First user:', {
        id: user.id,
        username: user.username,
        telegramUsername: user.telegramUsername,
        telegramUserId: user.telegramUserId,
        telegramChatId: user.telegramChatId,
        telegramNotificationsEnabled: user.telegramNotificationsEnabled,
      });
    }

    // Test update user with Telegram fields
    if (users.length > 0) {
      const userId = users[0].id;
      console.log('\nTesting update user with Telegram fields...');

      const updateData = {
        telegramUsername: 'testuser',
        telegramUserId: '123456789',
        telegramChatId: '987654321',
        telegramNotificationsEnabled: 1,
      };

      const updatedUser = await dbStorage.updateUser(userId, updateData);
      console.log('Updated user:', {
        id: updatedUser.id,
        username: updatedUser.username,
        telegramUsername: updatedUser.telegramUsername,
        telegramUserId: updatedUser.telegramUserId,
        telegramChatId: updatedUser.telegramChatId,
        telegramNotificationsEnabled: updatedUser.telegramNotificationsEnabled,
      });
    }
  } catch (error) {
    console.error('Error:', error);
  }
}

testTelegramFields();

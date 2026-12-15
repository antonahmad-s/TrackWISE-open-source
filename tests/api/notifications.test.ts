/**
 * Notifications API Test Suite
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';

const mockUserToken = 'mock-user-token';
// Use base URL without /api suffix to avoid double /api/api paths
const API_URL = process.env.TEST_API_URL || 'http://localhost:5000';

describe('Notifications API', () => {
  let testNotificationId: string;

  beforeAll(async () => {
    // Get or create a test notification
    const response = await fetch(`${API_URL}/api/notifications`, {
      headers: { Authorization: `Bearer ${mockUserToken}` },
    });
    const data = await response.json();
    if (data.data && data.data.length > 0) {
      testNotificationId = data.data[0].id;
    }
  });

  describe('DELETE /api/notifications/:id', () => {
    it('should delete own notification', async () => {
      if (!testNotificationId) {
        console.warn('No notification available for testing');
        return;
      }

      const response = await fetch(
        `${API_URL}/api/notifications/${testNotificationId}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${mockUserToken}` },
        }
      );

      const data = await response.json();
      expect(response.status).toBe(200);
      expect(data.success).toBe(true);
    });

    it('should return 401 without token', async () => {
      const response = await fetch(`${API_URL}/api/notifications/test-id`, {
        method: 'DELETE',
      });

      expect(response.status).toBe(401);
    });

    it('should return 404 for non-existent notification', async () => {
      const response = await fetch(
        `${API_URL}/api/notifications/00000000-0000-0000-0000-000000000000`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${mockUserToken}` },
        }
      );

      expect(response.status).toBe(404);
    });
  });

  describe('DELETE /api/notifications', () => {
    it('should delete all notifications', async () => {
      const response = await fetch(`${API_URL}/api/notifications`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${mockUserToken}` },
      });

      const data = await response.json();
      expect(response.status).toBe(200);
      expect(data.success).toBe(true);
    });

    it('should delete only read notifications', async () => {
      const response = await fetch(
        `${API_URL}/api/notifications?read_only=true`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${mockUserToken}` },
        }
      );

      const data = await response.json();
      expect(response.status).toBe(200);
      expect(data.message).toContain('read');
    });
  });
});

describe('Email Settings API', () => {
  const mockAdminToken = 'mock-admin-token';

  describe('DELETE /api/notifications/email-settings', () => {
    it('should reset email settings as admin', async () => {
      const response = await fetch(
        `${API_URL}/api/notifications/email-settings`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${mockAdminToken}` },
        }
      );

      const data = await response.json();
      expect(response.status).toBe(200);
      expect(data.success).toBe(true);
      expect(data.data).toHaveProperty('notify_on_bug_assigned');
    });

    it('should return 403 for non-admin', async () => {
      const response = await fetch(
        `${API_URL}/api/notifications/email-settings`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${mockUserToken}` },
        }
      );

      expect(response.status).toBe(403);
    });
  });

  describe('DELETE /api/notifications/email-provider', () => {
    it('should clear provider config as admin', async () => {
      const response = await fetch(
        `${API_URL}/api/notifications/email-provider`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${mockAdminToken}` },
        }
      );

      expect(response.status).toBe(200);
    });
  });
});

describe('Telegram API', () => {
  describe('DELETE /api/telegram/user-settings', () => {
    it('should disconnect telegram account', async () => {
      const response = await fetch(`${API_URL}/api/telegram/user-settings`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${mockUserToken}` },
      });

      const data = await response.json();
      expect(response.status).toBe(200);
      expect(data.success).toBe(true);
      expect(data.message).toContain('disconnected');
    });

    it('should require authentication', async () => {
      const response = await fetch(`${API_URL}/api/telegram/user-settings`, {
        method: 'DELETE',
      });

      expect(response.status).toBe(401);
    });
  });

  describe('DELETE /api/telegram/notification-settings', () => {
    it('should reset telegram notification settings', async () => {
      const response = await fetch(
        `${API_URL}/api/telegram/notification-settings`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${mockUserToken}` },
        }
      );

      const data = await response.json();
      expect(response.status).toBe(200);
      expect(data.success).toBe(true);
      expect(data.data).toHaveProperty('telegram_enabled');
    });
  });
});

// server/routes/notifications.routes.ts - Notification management routes
import { Hono } from 'hono';
import type { Context } from 'hono';
import { logger } from '../services/logging';
import { DatabaseStorage } from '../storage-db';

const storage = new DatabaseStorage();

type Variables = {
  user: any;
};

const notifications = new Hono<{ Variables: Variables }>();

// GET /api/notifications - List notifications
notifications.get('/', async (c: Context) => {
  try {
    const user = c.get('user');
    const userId = user.sub || user.id;
    const limit = parseInt(c.req.query('limit') || '50');
    const unreadOnly = c.req.query('unread') === 'true';

    // Fetch from storage (returns last 50)
    const notificationsList = await storage.getNotificationsByUserId(userId);

    // Filter in memory if needed
    let filtered = notificationsList;
    if (unreadOnly) {
      filtered = notificationsList.filter((n: any) => !n.isRead);
    }

    // Apply limit if less than 50 requested
    if (limit < 50) {
      filtered = filtered.slice(0, limit);
    }

    const transformedData = filtered.map((notification: any) => ({
      id: notification.id,
      userId: notification.userId,
      bugId: notification.bugId,
      type: notification.type,
      title: notification.title,
      message: notification.message,
      isRead: notification.isRead,
      createdAt: notification.createdAt,
    }));

    return c.json({
      success: true,
      data: transformedData,
      total: transformedData.length,
    });
  } catch (error: any) {
    logger.error('Notifications fetch error', error);
    return c.json(
      {
        success: false,
        message: 'Failed to fetch notifications',
        error: error.message,
      },
      500
    );
  }
});

// GET /api/notifications/unread-count - Get unread count
notifications.get('/unread-count', async (c: Context) => {
  try {
    const user = c.get('user');
    const userId = user.sub || user.id;

    const count = await storage.getUnreadNotificationCount(userId);

    return c.json({ success: true, data: { count } });
  } catch (error: any) {
    logger.error('Unread count error', error);
    return c.json(
      {
        success: false,
        message: 'Failed to count unread notifications',
        error: error.message,
      },
      500
    );
  }
});

// PATCH /api/notifications/:id/read - Mark as read
notifications.patch('/:id/read', async (c: Context) => {
  try {
    const id = c.req.param('id');
    await storage.markNotificationAsRead(id);

    return c.json({
      success: true,
      message: 'Notification marked as read',
    });
  } catch (error: any) {
    logger.error('Mark notification read error', error);
    return c.json(
      {
        success: false,
        message: 'Failed to mark notification as read',
        error: error.message,
      },
      500
    );
  }
});

// PATCH /api/notifications/read-all - Mark all as read
notifications.patch('/read-all', async (c: Context) => {
  try {
    const user = c.get('user');
    const userId = user.sub || user.id;

    await storage.markAllNotificationsAsRead(userId);

    return c.json({
      success: true,
      message: 'All notifications marked as read',
    });
  } catch (error: any) {
    logger.error('Mark all notifications read error', error);
    return c.json(
      {
        success: false,
        message: 'Failed to mark all notifications as read',
        error: error.message,
      },
      500
    );
  }
});

export default notifications;

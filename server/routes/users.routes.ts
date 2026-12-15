// server/routes/users.routes.ts - User management routes
import { Hono } from 'hono';
import type { Context } from 'hono';
import { logger } from '../services/logging';
import { DatabaseStorage } from '../storage-db';

const storage = new DatabaseStorage();

type Variables = {
  user: any;
};

const users = new Hono<{ Variables: Variables }>();

// GET /api/users - List all users
users.get('/', async (c: Context) => {
  try {
    const users = await storage.getAllUsers();

    const usersWithoutPassword = users.map((user: any) => ({
      id: user.id,
      username: user.username,
      email: user.email,
      fullName: user.fullName,
    }));

    return c.json({ success: true, data: usersWithoutPassword });
  } catch (error: any) {
    logger.error('Users endpoint error', error);
    return c.json(
      { success: false, message: 'Failed to get users', error: error.message },
      500
    );
  }
});

export default users;

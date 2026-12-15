// server/routes/parameters.routes.ts - Custom parameters management routes
import { Hono } from 'hono';
import type { Context } from 'hono';
import { logger } from '../services/logging';
import { db } from '../db';
import { bugParameters, insertBugParameterSchema } from '@shared/schema';
import { eq, and, ne } from 'drizzle-orm';

type Variables = {
  user: any;
};

const parameters = new Hono<{ Variables: Variables }>();

// Helper: Extract option values
const extractOptionValues = (options: any) => {
  if (!options) return [];
  if (Array.isArray(options)) return options;
  if (typeof options === 'string') {
    return options.split(',').map((opt) => opt.trim());
  }
  return [];
};

// GET /api/parameters - List all parameters
parameters.get('/', async (c: Context) => {
  try {
    const showInactive = c.req.query('showInactive') === 'true';

    let query = db.select().from(bugParameters);

    // Filter by isActive unless showInactive is true
    if (!showInactive) {
      query = query.where(eq(bugParameters.isActive, 1)) as any;
    }

    const params = await query.orderBy(bugParameters.order);

    const formattedParameters = params.map((param) => ({
      ...param,
      options: extractOptionValues(param.options),
      isSystemField: param.isSystemField === 1,
    }));

    return c.json({
      success: true,
      data: formattedParameters,
    });
  } catch (error: any) {
    logger.error('Fetch parameters error', error);
    return c.json({ message: 'Internal server error' }, 500);
  }
});

// POST /api/parameters - Create new parameter
parameters.post('/', async (c: Context) => {
  try {
    const user = c.get('user');
    if (user.role !== 'admin' && user.role !== 'superadmin') {
      return c.json({ message: 'Unauthorized' }, 403);
    }

    const body = await c.req.json();
    const validatedData = insertBugParameterSchema.parse(body);

    const existing = await db
      .select()
      .from(bugParameters)
      .where(eq(bugParameters.field, validatedData.field))
      .limit(1);

    if (existing.length > 0) {
      return c.json({ message: 'Parameter field already exists' }, 400);
    }

    // Check for duplicate order
    if (validatedData.order !== undefined && validatedData.order !== null) {
      const [duplicateOrder] = await db
        .select()
        .from(bugParameters)
        .where(
          and(
            eq(bugParameters.order, validatedData.order as number),
            eq(bugParameters.isActive, 1)
          )
        )
        .limit(1);

      if (duplicateOrder) {
        return c.json(
          {
            message: `Order ${validatedData.order} is already used by parameter "${duplicateOrder.fieldLabel}"`,
          },
          400
        );
      }
    }

    const [parameter] = await db
      .insert(bugParameters)
      .values({
        ...validatedData,
        isActive: 1,
        isSystemField: 0,
      })
      .returning();

    return c.json(
      {
        success: true,
        data: parameter,
        message: 'Parameter created successfully',
      },
      201
    );
  } catch (error: any) {
    logger.error('Create parameter error', error);
    return c.json({ message: error.message || 'Internal server error' }, 500);
  }
});

// PUT /api/parameters/:id - Update parameter
parameters.put('/:id', async (c: Context) => {
  try {
    const id = c.req.param('id');
    const user = c.get('user');

    if (user.role !== 'admin' && user.role !== 'superadmin') {
      return c.json({ message: 'Unauthorized' }, 403);
    }

    const [existing] = await db
      .select()
      .from(bugParameters)
      .where(eq(bugParameters.id, id))
      .limit(1);

    if (!existing) {
      return c.json({ message: 'Parameter not found' }, 404);
    }

    const body = await c.req.json();
    const validatedData = insertBugParameterSchema.partial().parse(body);

    // Check for duplicate order
    if (validatedData.order !== undefined && validatedData.order !== null) {
      const [duplicateOrder] = await db
        .select()
        .from(bugParameters)
        .where(
          and(
            eq(bugParameters.order, validatedData.order as number),
            eq(bugParameters.isActive, 1),
            ne(bugParameters.id, id)
          )
        )
        .limit(1);

      if (duplicateOrder) {
        return c.json(
          {
            message: `Order ${validatedData.order} is already used by parameter "${duplicateOrder.fieldLabel}"`,
          },
          400
        );
      }
    }

    const [updated] = await db
      .update(bugParameters)
      .set({
        ...validatedData,
        updatedAt: new Date(),
      })
      .where(eq(bugParameters.id, id))
      .returning();

    return c.json({
      success: true,
      data: updated,
      message: 'Parameter updated successfully',
    });
  } catch (error: any) {
    logger.error('Update parameter error', error);
    return c.json({ message: error.message || 'Internal server error' }, 500);
  }
});

// DELETE /api/parameters/:id - Delete parameter (custom only)
parameters.delete('/:id', async (c: Context) => {
  try {
    const id = c.req.param('id');
    const user = c.get('user');

    if (user.role !== 'admin' && user.role !== 'superadmin') {
      return c.json({ message: 'Unauthorized' }, 403);
    }

    const [existing] = await db
      .select()
      .from(bugParameters)
      .where(eq(bugParameters.id, id))
      .limit(1);

    if (!existing) {
      return c.json({ message: 'Parameter not found' }, 404);
    }

    if (existing.isSystemField) {
      return c.json({ message: 'Cannot delete system parameter' }, 400);
    }

    // Hard delete for custom parameters
    await db.delete(bugParameters).where(eq(bugParameters.id, id));

    return c.json({
      success: true,
      message: 'Parameter deleted successfully',
    });
  } catch (error: any) {
    logger.error('Delete parameter error', error);
    return c.json({ message: 'Internal server error' }, 500);
  }
});

export default parameters;

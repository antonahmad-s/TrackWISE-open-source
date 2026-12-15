// server/routes/bugs.routes.ts - Bug management routes
import { Hono } from 'hono';
import { logger } from '../services/logging';
import { DatabaseStorage } from '../storage-db';
import {
  normalizeStatusValue,
  normalizePriorityValue,
  normalizeSeverityValue,
  normalizeEnvironmentValue,
  normalizeServiceValue,
  sanitizeEnvironmentOption,
} from '@shared/normalizers';

const storage = new DatabaseStorage();

// Helper functions
const buildUserSummary = (userRaw: any, userId: any) => {
  if (!userRaw && !userId) return null;

  return {
    id: String(userRaw?.id ?? userId ?? ''),
    username: userRaw?.username ?? null,
    email: userRaw?.email ?? null,
    fullName: userRaw?.full_name ?? null,
  };
};

const coerceTags = (tags: any) => {
  if (!tags) return [];
  if (Array.isArray(tags)) return tags;
  if (typeof tags === 'string') {
    try {
      return JSON.parse(tags);
    } catch {
      return tags.split(',').map((t: string) => t.trim());
    }
  }
  return [];
};

const coerceCustomFields = (cf: any) => {
  if (!cf) return null;
  if (typeof cf === 'object' && !Array.isArray(cf)) return cf;
  if (typeof cf === 'string') {
    try {
      return JSON.parse(cf);
    } catch {
      return null;
    }
  }
  return null;
};

const normalizeBugRecord = (bug: any | null | undefined) => {
  if (!bug) return null;

  const reporterRaw =
    bug.reporter ??
    (bug.reporter_id
      ? {
          id: bug.reporter_id,
          username: bug.reporter_username,
          full_name: bug.reporter_full_name,
          email: bug.reporter_email,
        }
      : null);

  const assigneeRaw =
    bug.assignee ??
    (bug.assignee_id
      ? {
          id: bug.assignee_id,
          username: bug.assignee_username,
          full_name: bug.assignee_full_name,
          email: bug.assignee_email,
        }
      : null);

  const reporter = buildUserSummary(reporterRaw, bug.reporter_id);
  const assignee = buildUserSummary(assigneeRaw, bug.assignee_id);

  const normalizedStatus = normalizeStatusValue(bug.status) ?? 'Open';
  const normalizedPriority = normalizePriorityValue(bug.priority) ?? 'medium';
  const normalizedSeverity = normalizeSeverityValue(bug.severity) ?? 'minor';
  const normalizedEnvironment =
    normalizeEnvironmentValue(bug.environment) ??
    sanitizeEnvironmentOption(bug.environment);
  const normalizedService = normalizeServiceValue(bug.service);

  return {
    id: bug.id,
    bugNumber: bug.bug_number ?? bug.bugNumber ?? null,
    title: bug.title ?? '',
    description: bug.description ?? '',
    stepsToReproduce: bug.steps_to_reproduce ?? bug.stepsToReproduce ?? null,
    expectedBehavior: bug.expected_behavior ?? bug.expectedBehavior ?? null,
    actualBehavior: bug.actual_behavior ?? bug.actualBehavior ?? null,
    status: normalizedStatus,
    priority: normalizedPriority,
    severity: normalizedSeverity,
    reporterId:
      (reporter?.id ?? (bug.reporter_id ? String(bug.reporter_id) : null)) ||
      null,
    assigneeId:
      (assignee?.id ?? (bug.assignee_id ? String(bug.assignee_id) : null)) ||
      null,
    environment: normalizedEnvironment ?? null,
    projectName: bug.project_name ?? bug.projectName ?? null,
    service: normalizedService ?? null,
    serviceType: bug.service_type ?? bug.serviceType ?? null,
    browser: bug.browser ?? null,
    version: bug.version ?? null,
    tags: coerceTags(bug.tags),
    customFields: coerceCustomFields(bug.custom_fields ?? bug.customFields),
    createdAt: bug.created_at ?? bug.createdAt ?? null,
    updatedAt:
      bug.updated_at ??
      bug.updatedAt ??
      bug.created_at ??
      bug.createdAt ??
      null,
    resolvedAt: bug.resolved_at ?? bug.resolvedAt ?? null,
    closedAt: bug.closed_at ?? bug.closedAt ?? null,
    reporter: reporter ?? undefined,
    assignee: assignee ?? undefined,
  };
};

// Helper to load environment options
const loadEnvironmentOptions = async (): Promise<string[]> => {
  try {
    const { db } = await import('../db');
    const { bugParameters } = await import('@shared/schema');
    const { eq, and } = await import('drizzle-orm');
    const { normalizeEnvironmentOptions } = await import('@shared/normalizers');

    const [param] = await db
      .select({ options: bugParameters.options })
      .from(bugParameters)
      .where(
        and(
          eq(bugParameters.field, 'environment'),
          eq(bugParameters.isActive, 1)
        )
      )
      .limit(1);

    return normalizeEnvironmentOptions(param?.options);
  } catch (error) {
    logger.error('Failed to load environment options', { error });
    return ['staging', 'production', 'development'];
  }
};

const resolveEnvironmentFromOptions = (
  rawValue: unknown,
  options: string[]
): { value: string | null; provided: boolean; error?: string } => {
  const { matchEnvironmentToOptions } = require('@shared/normalizers');

  if (rawValue === undefined) {
    return { value: options[0] ?? 'staging', provided: false };
  }

  if (rawValue === null || rawValue === '') {
    return { value: null, provided: true };
  }

  const matched = matchEnvironmentToOptions(rawValue, options);
  if (!matched) {
    return {
      value: null,
      provided: true,
      error: `Environment must be one of: ${options.join(', ')}`,
    };
  }

  return { value: matched, provided: true };
};

const bugs = new Hono();

// GET /api/bugs - List bugs with filters
bugs.get('/', async (c) => {
  try {
    const pageQuery = c.req.query('page') || '1';
    const limitQuery = c.req.query('limit') || '20';
    const page = Math.max(1, parseInt(pageQuery) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(limitQuery) || 20));

    const status = c.req.query('status');
    const priority = c.req.query('priority');
    const severity = c.req.query('severity');
    const environment = c.req.query('environment');
    const service = c.req.query('service');
    const assigneeId = c.req.query('assigneeId');
    const reporterId = c.req.query('reporterId');
    const projectName = c.req.query('projectName');
    const search = c.req.query('search');
    const dateFrom = c.req.query('dateFrom');
    const dateTo = c.req.query('dateTo');
    const myBugsOnly = c.req.query('myBugsOnly') === 'true';

    const user = c.get('user');
    const userId = user.sub || user.id;

    // Fetch all matching bugs from storage
    const allBugs = await storage.getAllBugsWithUsers({
      status,
      priority,
      severity,
      environment,
      service,
      assigneeId,
      reporterId,
      projectName,
      search,
      dateFrom,
      dateTo,
      myBugsOnly,
      currentUserId: userId,
    });

    const count = allBugs.length;
    const paginatedBugs = allBugs.slice((page - 1) * limit, page * limit);

    // Normalize bugs
    const normalizedBugs = paginatedBugs.map((bug) => ({
      ...bug,
      createdAt:
        bug.createdAt instanceof Date
          ? bug.createdAt.toISOString()
          : bug.createdAt,
      updatedAt:
        bug.updatedAt instanceof Date
          ? bug.updatedAt.toISOString()
          : bug.updatedAt,
      resolvedAt:
        bug.resolvedAt instanceof Date
          ? bug.resolvedAt.toISOString()
          : bug.resolvedAt,
      closedAt:
        bug.closedAt instanceof Date
          ? bug.closedAt.toISOString()
          : bug.closedAt,
    }));

    return c.json({
      success: true,
      data: normalizedBugs,
      pagination: {
        page,
        limit,
        total: count,
        totalPages: Math.ceil(count / limit),
      },
    });
  } catch (error: any) {
    logger.error('Bugs fetch error', error);
    return c.json({ success: false, message: 'Failed to fetch bugs' }, 500);
  }
});

// POST /api/bugs - Create bug
bugs.post('/', async (c) => {
  try {
    const user = c.get('user');
    const body = await c.req.json();

    if (!body.title || !body.description) {
      return c.json({ message: 'Title and description are required' }, 400);
    }

    const normalizedPriority =
      normalizePriorityValue(body.priority) ?? 'medium';
    const normalizedSeverity = normalizeSeverityValue(body.severity) ?? 'minor';

    const environmentOptions = await loadEnvironmentOptions();
    const resolvedEnvironment = resolveEnvironmentFromOptions(
      body.environment,
      environmentOptions
    );

    if (resolvedEnvironment.error) {
      return c.json(
        { success: false, message: resolvedEnvironment.error },
        400
      );
    }

    const normalizedEnvironment =
      resolvedEnvironment.value ?? environmentOptions[0] ?? 'staging';

    const assigneeId =
      body.assigneeId !== undefined
        ? body.assigneeId
        : body.assignee_id !== undefined
          ? body.assignee_id
          : undefined;

    // Prepare custom fields as JSON string
    const customFieldsObject = {
      ...(body.customFields || {}),
      serviceType: body.serviceType || '',
    };
    const customFieldsString = JSON.stringify(customFieldsObject);

    // Create bug using storage
    const bug = await storage.createBug({
      title: body.title,
      description: body.description,
      stepsToReproduce: body.stepsToReproduce || null,
      expectedBehavior: body.expectedBehavior || null,
      actualBehavior: body.actualBehavior || null,
      priority: normalizedPriority,
      severity: normalizedSeverity,
      environment: normalizedEnvironment,
      projectName: body.projectName,
      service: body.service || '',
      browser: body.browser || null,
      version: body.version || null,
      tags: body.tags || null,
      customFields: customFieldsString,
      assigneeId: assigneeId ? String(assigneeId) : null,
      reporterId: user.sub,
      status: body.status || 'Open',
    } as any);

    return c.json({
      success: true,
      data: normalizeBugRecord(bug),
    });
  } catch (error: any) {
    logger.error('Create bug error', error);
    return c.json(
      {
        message: 'Internal server error',
        debug: error?.message || 'Unknown error',
      },
      500
    );
  }
});

// GET /api/bugs/:id - Get bug details
bugs.get('/:id', async (c) => {
  try {
    const id = c.req.param('id');
    const bug = await storage.getBugWithUsers(id);

    if (!bug) {
      return c.json({ message: 'Bug not found' }, 404);
    }

    return c.json({
      success: true,
      data: normalizeBugRecord(bug),
    });
  } catch (error: any) {
    logger.error('Get bug error', error);
    return c.json({ message: 'Internal server error' }, 500);
  }
});

// PATCH /api/bugs/:id - Update bug
bugs.patch('/:id', async (c) => {
  try {
    const id = c.req.param('id');
    const body = await c.req.json();

    const environmentOptions = await loadEnvironmentOptions();

    // Map body to update data
    const updateData: any = {};
    if (body.title !== undefined) updateData.title = body.title;
    if (body.description !== undefined)
      updateData.description = body.description;
    if (body.status !== undefined)
      updateData.status = normalizeStatusValue(body.status);
    if (body.priority !== undefined)
      updateData.priority = normalizePriorityValue(body.priority);
    if (body.severity !== undefined)
      updateData.severity = normalizeSeverityValue(body.severity);
    if (body.environment !== undefined) {
      const resolvedEnvironment = resolveEnvironmentFromOptions(
        body.environment,
        environmentOptions
      );

      if (resolvedEnvironment.error) {
        return c.json(
          { success: false, message: resolvedEnvironment.error },
          400
        );
      }

      updateData.environment =
        resolvedEnvironment.value ?? updateData.environment ?? null;
    }
    if (body.service !== undefined) updateData.service = body.service;
    if (body.projectName !== undefined)
      updateData.projectName = body.projectName;
    if (body.stepsToReproduce !== undefined)
      updateData.stepsToReproduce = body.stepsToReproduce;
    if (body.expectedBehavior !== undefined)
      updateData.expectedBehavior = body.expectedBehavior;
    if (body.actualBehavior !== undefined)
      updateData.actualBehavior = body.actualBehavior;
    if (body.assigneeId !== undefined) updateData.assigneeId = body.assigneeId;
    if (body.tags !== undefined) updateData.tags = body.tags;
    if (body.customFields !== undefined)
      updateData.customFields = body.customFields;
    if (body.serviceType !== undefined) {
      updateData.customFields = {
        ...(updateData.customFields || body.customFields || {}),
        serviceType: body.serviceType,
      };
    }

    const updatedBug = await storage.updateBug(id, updateData);

    if (!updatedBug) {
      return c.json({ message: 'Bug not found or update failed' }, 404);
    }

    return c.json({
      success: true,
      data: normalizeBugRecord(updatedBug),
    });
  } catch (error: any) {
    logger.error('Update bug error', error);
    return c.json({ message: 'Internal server error' }, 500);
  }
});

// DELETE /api/bugs/:id - Delete bug
bugs.delete('/:id', async (c) => {
  try {
    const id = c.req.param('id');
    const user = c.get('user');

    if (user.role !== 'admin' && user.role !== 'superadmin') {
      return c.json({ message: 'Unauthorized' }, 403);
    }

    const success = await storage.deleteBug(id);

    if (!success) {
      return c.json({ message: 'Bug not found' }, 404);
    }

    return c.json({ success: true, message: 'Bug deleted successfully' });
  } catch (error: any) {
    logger.error('Delete bug error', error);
    return c.json({ message: 'Internal server error' }, 500);
  }
});

export default bugs;

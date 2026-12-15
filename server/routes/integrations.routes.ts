// server/routes/integrations.routes.ts - External integrations routes (Sheets, etc.)
import { Hono } from 'hono';
import type { Context } from 'hono';
import { logger } from '../services/logging';
import { DatabaseStorage } from '../storage-db';
import {
  normalizeStatusValue,
  normalizePriorityValue,
  normalizeSeverityValue,
  normalizeEnvironmentValue,
  normalizeServiceValue,
} from '@shared/normalizers';

const storage = new DatabaseStorage();

type Variables = {
  user: any;
};

const integrations = new Hono<{ Variables: Variables }>();

// Helper functions
const coerceTags = (value: any): string[] => {
  if (Array.isArray(value)) return value.map(String);
  if (typeof value === 'string') {
    return value
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
};

const coerceCustomFields = (value: any): Record<string, any> | null => {
  if (!value) return null;
  if (typeof value === 'string') {
    try {
      return JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (typeof value === 'object') return value;
  return null;
};

const resolveUserId = async (identifier: any): Promise<string | null> => {
  if (!identifier) return null;
  const id = Number(identifier);
  if (!isNaN(id)) {
    const user = await storage.getUserById(id);
    return user ? user.id : null;
  }
  if (typeof identifier === 'string') {
    if (identifier.includes('@')) {
      const user = await storage.getUserByEmail(identifier);
      return user ? user.id : null;
    }
    const user = await storage.getUserByUsername(identifier);
    return user ? user.id : null;
  }
  return null;
};

const loadEnvironmentOptions = async (): Promise<string[]> => {
  try {
    const { db } = await import('../db');
    const { bugParameters } = await import('@shared/schema');
    const { eq } = await import('drizzle-orm');

    const [envParam] = await db
      .select()
      .from(bugParameters)
      .where(eq(bugParameters.field, 'environment'))
      .limit(1);

    if (envParam?.options) {
      const opts: any = envParam.options;
      if (Array.isArray(opts)) return opts;
      if (typeof opts === 'string') {
        return opts.split(',').map((o: string) => o.trim());
      }
    }
  } catch (err: any) {
    logger.error('Failed to load environment options', err);
  }
  return ['development', 'staging', 'production'];
};

const resolveEnvironmentFromOptions = (
  input: any,
  options: string[]
): { value?: string; error?: string } => {
  if (!input) return {};
  const inputStr = String(input).trim().toLowerCase();
  const match = options.find((opt) => opt.toLowerCase() === inputStr);
  if (match) return { value: match };
  return {
    error: `Invalid environment: "${input}". Allowed: ${options.join(', ')}`,
  };
};

const normalizeBugRecord = (bug: any): any => {
  return {
    ...bug,
    customFields: coerceCustomFields(bug.customFields ?? bug.custom_fields),
  };
};

// POST /api/integrations/sheets/bugs - Import bugs from Google Sheets
integrations.post('/sheets/bugs', async (c: Context) => {
  try {
    const payload = await c.req.json();
    const rows = Array.isArray(payload)
      ? payload
      : Array.isArray(payload?.rows)
        ? payload.rows
        : [];

    if (!rows || rows.length === 0) {
      return c.json(
        {
          success: false,
          message:
            'No rows provided. Send an array or { rows: [...] } from the Sheet.',
        },
        400
      );
    }

    const environmentOptions = await loadEnvironmentOptions();
    const currentUser = c.get('user');

    const reporterFallback =
      (await resolveUserId(process.env.SHEET_SYNC_REPORTER_ID)) ||
      (await resolveUserId(process.env.SHEET_SYNC_REPORTER_EMAIL)) ||
      (await resolveUserId(process.env.SHEET_SYNC_REPORTER_USERNAME)) ||
      (await resolveUserId(currentUser?.sub || currentUser?.id));

    // Extract external IDs from incoming rows to check for duplicates more efficiently
    const incomingExternalIds = rows
      .map((row: any) => {
        const extId =
          row?.externalId || row?.sheetRowId || row?.sheet_id || row?.rowId;
        return extId ? String(extId).trim() : null;
      })
      .filter(Boolean);

    // Only load existing bugs that match the incoming external IDs
    const existingExternalIds = new Set<string>();

    if (incomingExternalIds.length > 0) {
      // Query in batches to avoid memory issues with large datasets
      const batchSize = 50;
      for (let i = 0; i < incomingExternalIds.length; i += batchSize) {
        const batch = incomingExternalIds.slice(i, i + batchSize);
        try {
          const existingBugs = await storage.getAllBugs();
          existingBugs.forEach((bug: any) => {
            const cf = coerceCustomFields(
              bug.customFields ?? bug.custom_fields
            );
            const extId =
              cf?.sheetRowId ||
              cf?.sheet_row_id ||
              cf?.externalId ||
              cf?.sheetId;
            if (extId && batch.includes(String(extId))) {
              existingExternalIds.add(String(extId));
            }
          });
        } catch (error) {
          logger.error('Error loading existing bugs batch', String(error));
          // Continue processing even if this batch fails
        }
      }
    }

    const normalizeTagsFromRow = (value: any) => {
      const parsed = coerceTags(value);
      return Array.isArray(parsed) ? parsed : [];
    };

    const results: any[] = [];

    for (const [index, raw] of rows.entries()) {
      try {
        const row = raw || {};

        const title = String(
          row.title ?? row.bugTitle ?? row.summary ?? ''
        ).trim();
        const description = String(
          row.description ?? row.detail ?? row.summary ?? ''
        ).trim();
        const projectName = String(
          row.projectName ?? row.project ?? row.project_name ?? ''
        ).trim();
        const service = String(
          row.service ?? row.module ?? row.serviceName ?? ''
        ).trim();

        if (!title || !description || !projectName || !service) {
          results.push({
            index,
            success: false,
            message:
              'Missing required fields: title, description, projectName, service',
          });
          continue;
        }

        const externalIdRaw =
          row.externalId ?? row.sheetRowId ?? row.sheet_id ?? row.rowId;
        const externalId =
          externalIdRaw === undefined || externalIdRaw === null
            ? ''
            : String(externalIdRaw).trim();

        if (externalId && existingExternalIds.has(externalId)) {
          results.push({
            index,
            success: true,
            skipped: true,
            externalId,
            message: 'Skipped (already imported by externalId)',
          });
          continue;
        }

        const reporterId =
          (await resolveUserId(
            row.reporterEmail || row.reporterId || row.reporterUsername
          )) || reporterFallback;

        if (!reporterId) {
          results.push({
            index,
            success: false,
            message:
              'Reporter not found. Provide reporterEmail/reporterId or set SHEET_SYNC_REPORTER_ID.',
          });
          continue;
        }

        const assigneeId =
          (await resolveUserId(
            row.assigneeEmail || row.assigneeId || row.assigneeUsername
          )) || null;

        const envResolution = resolveEnvironmentFromOptions(
          row.environment ?? row.env,
          environmentOptions
        );

        if (envResolution.error) {
          results.push({ index, success: false, message: envResolution.error });
          continue;
        }

        // Extract custom fields
        const SYSTEM_FIELDS_SHEET = [
          'title',
          'description',
          'stepsToReproduce',
          'steps',
          'expectedBehavior',
          'actualBehavior',
          'priority',
          'severity',
          'environment',
          'env',
          'projectName',
          'service',
          'browser',
          'version',
          'tags',
          'labels',
          'status',
          'reporterEmail',
          'reporterId',
          'reporterUsername',
          'assigneeEmail',
          'assigneeId',
          'assigneeUsername',
          'externalId',
          'sheetRowId',
          'sheet_id',
          'rowId',
        ];

        const customFieldsBase = coerceCustomFields(row.customFields) || {};
        const dynamicCustomFields: Record<string, unknown> = {};

        Object.keys(row).forEach((key) => {
          const isSystemField = SYSTEM_FIELDS_SHEET.includes(key);
          const isCustomFieldsKey = key === 'customFields';
          const value = row[key];
          const isEmptyValue =
            value === undefined || value === null || value === '';

          if (!isSystemField && !isCustomFieldsKey && !isEmptyValue) {
            dynamicCustomFields[key] = value;
          }
        });

        const customFields = {
          ...customFieldsBase,
          ...dynamicCustomFields,
          ...(externalId ? { sheetRowId: externalId } : {}),
        };

        const customFieldsJson =
          Object.keys(customFields).length > 0
            ? JSON.stringify(customFields)
            : null;

        const bug = await storage.createBug({
          title,
          description,
          stepsToReproduce: row.stepsToReproduce ?? row.steps ?? null,
          expectedBehavior: row.expectedBehavior ?? null,
          actualBehavior: row.actualBehavior ?? null,
          priority: normalizePriorityValue(row.priority) ?? 'medium',
          severity: normalizeSeverityValue(row.severity) ?? 'minor',
          environment:
            envResolution.value ??
            environmentOptions[0] ??
            normalizeEnvironmentValue(row.environment) ??
            'staging',
          projectName,
          service: normalizeServiceValue(service) ?? service,
          browser: row.browser ?? null,
          version: row.version ?? null,
          tags: normalizeTagsFromRow(row.tags ?? row.labels ?? []),
          customFields: customFieldsJson,
          assigneeId,
          reporterId,
          status: normalizeStatusValue(row.status) ?? 'Open',
        } as any);

        if (externalId) {
          existingExternalIds.add(externalId);
        }

        results.push({
          index,
          success: true,
          externalId: externalId || undefined,
          data: normalizeBugRecord(bug),
        });
      } catch (rowError: any) {
        results.push({
          index,
          success: false,
          message:
            rowError?.message || 'Failed to import row. Please verify payload.',
        });
      }
    }

    return c.json({
      success: true,
      created: results.filter((r) => r.success && !r.skipped).length,
      skipped: results.filter((r) => r.skipped).length,
      total: rows.length,
      results,
    });
  } catch (error: any) {
    logger.error('Sheet import error', error);
    return c.json(
      {
        success: false,
        message: 'Failed to import bugs from sheet',
        error: error?.message || 'Unknown error',
      },
      500
    );
  }
});

// PATCH /api/integrations/sheets/bugs - Update bugs from Google Sheets
integrations.patch('/sheets/bugs', async (c: Context) => {
  try {
    const payload = await c.req.json();
    const updates = Array.isArray(payload)
      ? payload
      : Array.isArray(payload?.updates)
        ? payload.updates
        : [];

    if (!updates || updates.length === 0) {
      return c.json(
        {
          success: false,
          message:
            'No updates provided. Send an array or { updates: [...] } from the Sheet.',
        },
        400
      );
    }

    const environmentOptions = await loadEnvironmentOptions();
    const results: any[] = [];

    // Extract all sheet row IDs from updates to query more efficiently
    const sheetRowIds = updates
      .map((u: any) => u.sheetRowId || u.externalId || u.rowId)
      .filter(Boolean)
      .map(String);

    // Pre-load all bugs once to avoid repeated getAllBugs() calls
    const allBugs = await storage.getAllBugs();
    const sheetRowIdToBug = new Map<string, any>();

    allBugs.forEach((bug: any) => {
      const cf = coerceCustomFields(bug.customFields ?? bug.custom_fields);
      const extId =
        cf?.sheetRowId || cf?.sheet_row_id || cf?.externalId || cf?.sheetId;
      if (extId) {
        // Normalize: trim whitespace and convert to string
        const normalizedExtId = String(extId).trim();
        sheetRowIdToBug.set(normalizedExtId, bug);
      }
    });

    console.log('[SHEET UPDATE - DEV] Built lookup map:', {
      totalBugsLoaded: allBugs.length,
      bugsWithExternalIds: sheetRowIdToBug.size,
      sampleKeys: Array.from(sheetRowIdToBug.keys()).slice(0, 10)
    });

    console.log('[SHEET UPDATE - DEV] Processing updates:', {
      totalUpdates: updates.length,
      sheetRowIdsToFind: sheetRowIds
    });

    for (const [index, update] of updates.entries()) {
      try {
        const sheetRowId =
          update.sheetRowId || update.externalId || update.rowId;

        if (!sheetRowId) {
          results.push({
            index,
            success: false,
            message: 'Missing sheetRowId/externalId/rowId to identify the bug',
          });
          continue;
        }

        // Normalize to string and trim
        const normalizedSheetRowId = String(sheetRowId).trim();

        // Find bug from pre-loaded map
        coconsole.log('[SHEET UPDATE - DEV] Bug not found:', {
            index,
            sheetRowId: normalizedSheetRowId,
            availableKeys: Array.from(sheetRowIdToBug.keys()).slice(0, 20)
          });
          results.push({
            index,
            success: false,
            sheetRowId: normalizedSheetRowId,
            message: `Bug not found with sheetRowId: ${normalizedS
          normalizedSheetRowId,
          found: !!bug,
          bugId: bug?.id
        });

        if (!bug) {
          results.push({
            index,
            success: false,
            sheetRowId,
            message: `Bug not found with sheetRowId: ${sheetRowId}`,
          });
          continue;
        }

        // Build update data
        const updateData: any = {};

        if (update.status !== undefined) {
          updateData.status = normalizeStatusValue(update.status);
        }
        if (update.priority !== undefined) {
          updateData.priority = normalizePriorityValue(update.priority);
        }
        if (update.severity !== undefined) {
          updateData.severity = normalizeSeverityValue(update.severity);
        }
        if (update.environment !== undefined) {
          const resolvedEnvironment = resolveEnvironmentFromOptions(
            update.environment,
            environmentOptions
          );
          if (resolvedEnvironment.error) {
            results.push({
              index,
              success: false,
              sheetRowId,
              message: resolvedEnvironment.error,
            });
            continue;
          }
          updateData.environment = resolvedEnvironment.value;
        }

        // Resolve reporter email to ID
        if (
          update.reporterEmail ||
          update.reporterId ||
          update.reporterUsername
        ) {
          const reporterId = await resolveUserId(
            update.reporterEmail || update.reporterId || update.reporterUsername
          );
          if (reporterId) {
            updateData.reporterId = reporterId;
          }
        }

        // Resolve assignee email to ID
        if (
          update.assigneeEmail ||
          update.assigneeId ||
          update.assigneeUsername
        ) {
          const assigneeId = await resolveUserId(
            update.assigneeEmail || update.assigneeId || update.assigneeUsername
          );
          updateData.assigneeId = assigneeId || null;
        }

        // Update other fields
        if (update.title !== undefined) updateData.title = update.title;
        if (update.description !== undefined)
          updateData.description = update.description;
        if (update.service !== undefined) {
          updateData.service =
            normalizeServiceValue(update.service) ?? update.service;
        }
        if (update.projectName !== undefined)
          updateData.projectName = update.projectName;
        if (update.browser !== undefined) updateData.browser = update.browser;
        if (update.version !== undefined) updateData.version = update.version;

        // Update custom fields dynamically
        const SYSTEM_FIELDS_UPDATE = [
          'title',
          'description',
          'status',
          'priority',
          'severity',
          'environment',
          'projectName',
          'service',
          'browser',
          'version',
          'reporterEmail',
          'reporterId',
          'reporterUsername',
          'assigneeEmail',
          'assigneeId',
          'assigneeUsername',
          'sheetRowId',
          'externalId',
          'rowId',
        ];

        const existingCustomFields =
          coerceCustomFields(bug.customFields ?? bug.custom_fields) || {};
        const updatedCustomFields = { ...existingCustomFields };
        let hasCustomFieldUpdates = false;

        Object.keys(update).forEach((key) => {
          if (
            !SYSTEM_FIELDS_UPDATE.includes(key) &&
            update[key] !== undefined
          ) {
            updatedCustomFields[key] = update[key];
            hasCustomFieldUpdates = true;
          }
        });

        if (hasCustomFieldUpdates) {
          updateData.customFields = updatedCustomFields;
        }

        // Perform update
        const updatedBug = await storage.updateBug(bug.id, updateData);

        if (!updatedBug) {
          results.push({
            index,
            success: false,
            sheetRowId,
            message: 'Bug update failed',
          });
          continue;
        }

        results.push({
          index,
          success: true,
          sheetRowId,
          bugId: bug.id,
          data: normalizeBugRecord(updatedBug),
        });
      } catch (updateError: any) {
        results.push({
          index,
          success: false,
          message:
            updateError?.message ||
            'Failed to update bug. Please verify payload.',
        });
      }
    }

    return c.json({
      success: true,
      updated: results.filter((r) => r.success).length,
      failed: results.filter((r) => !r.success).length,
      total: updates.length,
      results,
    });
  } catch (error: any) {
    logger.error('Sheet update error', error);
    return c.json(
      {
        success: false,
        message: 'Failed to update bugs from sheet',
        error: error?.message || 'Unknown error',
      },
      500
    );
  }
});

export default integrations;

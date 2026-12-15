// server/utils/normalization.utils.ts - Data normalization utilities
import {
  normalizeStatusValue,
  normalizePriorityValue,
  normalizeSeverityValue,
  normalizeEnvironmentValue,
  sanitizeEnvironmentOption,
  normalizeServiceValue,
} from '@shared/normalizers';

/**
 * Get permissions based on user role
 */
export const getPermissionsForRole = (role: string | null): string[] => {
  if (!role) return [];

  switch (role) {
    case 'superadmin':
    case 'admin':
      return ['*']; // Full access
    case 'qa':
      return [
        'bugs.view',
        'bugs.create',
        'bugs.edit',
        'bugs.assign',
        'comments.create',
        'reports.view',
        'reports.export',
      ];
    case 'be':
    case 'fe':
    case 'mobile':
      return ['bugs.view', 'bugs.edit', 'comments.create', 'reports.view'];
    case 'pm':
      return [
        'bugs.view',
        'bugs.create',
        'bugs.edit',
        'bugs.assign',
        'reports.view',
        'reports.export',
      ];
    default:
      return ['bugs.view', 'reports.view'];
  }
};

/**
 * Normalize user record from database
 */
export const normalizeUserRecord = (
  user: any | null | undefined,
  includePermissions = false
) => {
  if (!user) return null;

  const id = user.id ?? user.user_id ?? user.sub ?? null;
  const role = user.role ?? null;

  const result: Record<string, any> = {
    id: id !== null && id !== undefined ? String(id) : null,
    username: user.username ?? null,
    email: user.email ?? null,
    fullName: user.full_name ?? user.fullName ?? null,
    role: role,
    profilePicture:
      user.profile_picture ?? user.profilePicture ?? user.avatar_url ?? null,
    createdAt: user.created_at ?? user.createdAt ?? null,
    updatedAt: user.updated_at ?? user.updatedAt ?? null,
    telegramUserId: user.telegram_user_id ?? user.telegramUserId ?? null,
    telegramUsername: user.telegram_username ?? user.telegramUsername ?? null,
    telegramChatId: user.telegram_chat_id ?? user.telegramChatId ?? null,
  };

  // Include permissions if requested (for getCurrentUser endpoint)
  if (includePermissions) {
    result.permissions = user.permissions ?? getPermissionsForRole(role);
  }

  return result;
};

/**
 * Build user summary for bug records
 */
export const buildUserSummary = (
  user: any | null | undefined,
  fallbackId?: string | null
) => {
  if (!user && !fallbackId) {
    return null;
  }

  const normalized = normalizeUserRecord(user);

  if (!normalized) {
    const summaryName =
      user?.full_name ??
      user?.fullName ??
      user?.username ??
      user?.email ??
      'Unknown';

    return {
      id: fallbackId ?? null,
      name: summaryName,
      username: user?.username ?? undefined,
      email: user?.email ?? undefined,
      fullName:
        user?.full_name ?? user?.fullName ?? user?.username ?? undefined,
    };
  }

  const name =
    normalized.fullName || normalized.username || normalized.email || 'Unknown';

  return {
    id: normalized.id ?? (fallbackId !== undefined ? fallbackId : null),
    name,
    username: normalized.username ?? undefined,
    email: normalized.email ?? undefined,
    fullName: normalized.fullName ?? undefined,
    profilePicture: normalized.profilePicture ?? undefined,
  };
};

/**
 * Coerce custom fields to object
 */
export const coerceCustomFields = (value: any) => {
  if (!value) return {};
  if (typeof value === 'string') {
    try {
      return JSON.parse(value);
    } catch {
      return {};
    }
  }
  if (typeof value === 'object') {
    return value;
  }
  return {};
};

/**
 * Coerce tags to array
 */
export const coerceTags = (value: any) => {
  if (!value) return [];
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') {
    return value
      .split(',')
      .map((tag) => tag.trim())
      .filter((tag) => tag.length > 0);
  }
  return [];
};

/**
 * Normalize bug record from database
 */
export const normalizeBugRecord = (bug: any | null | undefined) => {
  if (!bug) return null;

  const reporterRaw =
    bug.reporter ??
    (bug.reporter_id || bug.reporter_username || bug.reporter_full_name
      ? {
          id: bug.reporter_id,
          username: bug.reporter_username,
          full_name: bug.reporter_full_name,
          email: bug.reporter_email,
        }
      : null);

  const assigneeRaw =
    bug.assignee ??
    (bug.assignee_id || bug.assignee_username || bug.assignee_full_name
      ? {
          id: bug.assignee_id,
          username: bug.assignee_username,
          full_name: bug.assignee_full_name,
          email: bug.assignee_email,
        }
      : null);

  const reporter = buildUserSummary(reporterRaw, bug.reporter_id);
  const assignee = buildUserSummary(assigneeRaw, bug.assignee_id);

  const createdAt = bug.created_at ?? bug.createdAt ?? bug.created_on ?? null;
  const updatedAt =
    bug.updated_at ??
    bug.updatedAt ??
    bug.modified_at ??
    bug.modifiedAt ??
    createdAt;

  const normalizedStatus = normalizeStatusValue(bug.status) ?? 'Open';
  const normalizedPriority = normalizePriorityValue(bug.priority) ?? 'medium';
  const normalizedSeverity = normalizeSeverityValue(bug.severity) ?? 'minor';
  const normalizedEnvironment =
    normalizeEnvironmentValue(bug.environment) ??
    sanitizeEnvironmentOption(bug.environment);

  const rawService =
    (bug.service as string | undefined | null) ??
    (bug as any).service_name ??
    null;
  const normalizedService =
    normalizeServiceValue(rawService) ||
    (rawService ? String(rawService).trim() : null);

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
    serviceType: bug.custom_fields
      ? JSON.parse(bug.custom_fields).serviceType
      : null,
    browser: bug.browser ?? null,
    version: bug.version ?? null,
    tags: coerceTags(bug.tags),
    customFields: coerceCustomFields(bug.custom_fields ?? bug.customFields),
    createdAt,
    updatedAt: updatedAt ?? createdAt,
    resolvedAt: bug.resolved_at ?? bug.resolvedAt ?? null,
    closedAt: bug.closed_at ?? bug.closedAt ?? null,
    reporter: reporter ?? undefined,
    assignee: assignee ?? undefined,
  };
};

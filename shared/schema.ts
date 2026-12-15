import { sql } from 'drizzle-orm';
import {
  pgTable,
  text,
  varchar,
  timestamp,
  integer,
  pgEnum,
  serial,
  jsonb,
  index,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { createInsertSchema, createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';

// ============================================
// ENUMS
// ============================================

export const statusEnum = pgEnum('status', [
  'new',
  'in_progress',
  'testing',
  'resolved',
  'closed',
]);

export const priorityEnum = pgEnum('priority', [
  'critical',
  'high',
  'medium',
  'low',
]);

export const severityEnum = pgEnum('severity', [
  'critical',
  'major',
  'minor',
  'trivial',
  'unset',
]);

export const environmentEnum = pgEnum('environment', [
  'staging',
  'uat',
  'production',
]);

export const serviceEnum = pgEnum('service', [
  'web-app',
  'mobile-app',
  'admin-panel',
  'integration',
  'portal',
]);

// Removed serverEnum, will use dynamic serviceType parameter

export const roleEnum = pgEnum('role', [
  'superadmin',
  'admin',
  'qa',
  'be',
  'fe',
  'mobile',
  'pm',
]);

export const notificationTypeEnum = pgEnum('notification_type', [
  'bug_created',
  'bug_assigned',
  'bug_status_changed',
  'bug_commented',
  'bug_updated',
]);

// ============================================
// USERS TABLE
// ============================================

export const users = pgTable(
  'users',
  {
    id: varchar('id', { length: 36 })
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    username: text('username').notNull().unique(),
    password: text('password').notNull(),
    email: text('email').notNull().unique(),
    fullName: text('full_name'),
    profilePicture: text('profile_picture'),
    role: roleEnum('role').notNull().default('qa'),
    // Telegram integration fields
    telegramUsername: text('telegram_username'),
    telegramUserId: text('telegram_user_id'),
    telegramChatId: text('telegram_chat_id'),
    telegramNotificationsEnabled: integer(
      'telegram_notifications_enabled'
    ).default(1),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => ({
    // Performance indexes
    usernameIdx: index('idx_users_username').on(table.username),
    emailIdx: index('idx_users_email').on(table.email),
    roleIdx: index('idx_users_role').on(table.role),
  })
);

export const insertUserSchema = createInsertSchema(users, {
  username: z
    .string()
    .min(3, { message: 'Username must be at least 3 characters long' })
    .max(50, { message: 'Username must not exceed 50 characters' }),
  password: z
    .string()
    .min(8, { message: 'Password must be at least 8 characters long' })
    .max(100, { message: 'Password must not exceed 100 characters' }),
  email: z.string().email({ message: 'Please enter a valid email address' }),
  fullName: z
    .string()
    .min(1, { message: 'Full Name is required' })
    .max(100, { message: 'Full Name must not exceed 100 characters' })
    .optional(),
  role: z
    .enum(['superadmin', 'admin', 'qa', 'be', 'fe', 'mobile', 'pm'])
    .default('qa'),
  telegramUserId: z
    .string()
    .max(50, { message: 'Telegram User ID must not exceed 50 characters' })
    .optional(),
  telegramUsername: z
    .string()
    .max(100, { message: 'Telegram Username must not exceed 100 characters' })
    .optional(),
  telegramChatId: z
    .string()
    .max(50, { message: 'Telegram Chat ID must not exceed 50 characters' })
    .optional(),
  telegramNotificationsEnabled: z
    .number()
    .int()
    .min(0)
    .max(1)
    .default(1)
    .optional(),
}).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

// Admin-specific schema for creating users (more lenient validation)
export const adminCreateUserSchema = z.object({
  username: z
    .string()
    .min(3, { message: 'Username must be at least 3 characters long' })
    .max(50, { message: 'Username must not exceed 50 characters' }),
  password: z
    .string()
    .min(6, { message: 'Password must be at least 6 characters long' })
    .max(100, { message: 'Password must not exceed 100 characters' }),
  email: z.string().email({ message: 'Please enter a valid email address' }),
  fullName: z
    .string()
    .min(1, { message: 'Full Name is required' })
    .max(100, { message: 'Full Name must not exceed 100 characters' })
    .optional(),
  role: z
    .enum(['superadmin', 'admin', 'qa', 'be', 'fe', 'mobile', 'pm'])
    .default('qa')
    .optional(),
  telegramUserId: z
    .string()
    .max(50, { message: 'Telegram User ID must not exceed 50 characters' })
    .optional(),
  telegramUsername: z
    .string()
    .max(100, { message: 'Telegram Username must not exceed 100 characters' })
    .optional(),
  telegramChatId: z
    .string()
    .max(50, { message: 'Telegram Chat ID must not exceed 50 characters' })
    .optional(),
  telegramNotificationsEnabled: z
    .number()
    .int()
    .min(0)
    .max(1)
    .default(1)
    .optional(),
});

export const selectUserSchema = createSelectSchema(users);

export type InsertUser = z.infer<typeof insertUserSchema>;
export type AdminCreateUser = z.infer<typeof adminCreateUserSchema>;
export type User = typeof users.$inferSelect;

// ============================================
// PERMISSIONS TABLE
// ============================================

export const permissions = pgTable('permissions', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  permissionId: varchar('permission_id', { length: 100 }).notNull().unique(), // e.g., 'bugs.view', 'users.edit'
  name: varchar('name', { length: 200 }).notNull(), // e.g., 'View Bugs', 'Edit Users'
  description: text('description'),
  category: varchar('category', { length: 50 }).notNull(), // e.g., 'bugs', 'users', 'settings'
  isSystem: integer('is_system').notNull().default(1), // 1 = system permission (cannot delete), 0 = custom
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const insertPermissionSchema = createInsertSchema(permissions, {
  permissionId: z
    .string()
    .min(3, { message: 'Permission ID must be at least 3 characters long' })
    .max(100, { message: 'Permission ID must not exceed 100 characters' })
    .regex(/^[a-z_]+\.[a-z_]+$/, {
      message:
        'Permission ID must be in format "category.action" (e.g., "bugs.view")',
    }),
  name: z
    .string()
    .min(2, { message: 'Permission name must be at least 2 characters long' })
    .max(200, { message: 'Permission name must not exceed 200 characters' }),
  description: z
    .string()
    .max(500, { message: 'Description must not exceed 500 characters' })
    .optional(),
  category: z
    .string()
    .min(2, { message: 'Category must be at least 2 characters long' })
    .max(50, { message: 'Category must not exceed 50 characters' }),
}).omit({
  createdAt: true,
  updatedAt: true,
  isSystem: true,
});

export const selectPermissionSchema = createSelectSchema(permissions);

export type InsertPermission = z.infer<typeof insertPermissionSchema>;
export type Permission = typeof permissions.$inferSelect;

// ============================================
// ROLES TABLE
// ============================================

export const roles = pgTable('roles', {
  id: varchar('id', { length: 36 })
    .primaryKey()
    .default(sql`gen_random_uuid()`),
  name: text('name').notNull().unique(), // e.g., 'qa', 'developer', 'custom_role'
  displayName: text('display_name').notNull(), // e.g., 'QA Tester', 'Developer'
  description: text('description'),

  // Permissions stored as JSON array of permission IDs
  permissions: text('permissions').notNull(), // JSON string: ["bugs.view", "users.edit"]

  isSystem: integer('is_system').notNull().default(0), // 0 = custom, 1 = system role (cannot delete)

  // UI Display Options (parameterized but not required to display)
  color: varchar('color', { length: 20 }), // e.g., '#dc2626'
  icon: varchar('icon', { length: 100 }), // Optional icon identifier for future use
  sortOrder: integer('sort_order').default(0), // Order for displaying roles in UI

  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const insertRoleSchema = createInsertSchema(roles, {
  name: z
    .string()
    .min(2, { message: 'Role name must be at least 2 characters long' })
    .max(50, { message: 'Role name must not exceed 50 characters' })
    .regex(/^[a-z_]+$/, {
      message: 'Role name must be lowercase letters and underscores only',
    }),
  displayName: z
    .string()
    .min(2, { message: 'Display name must be at least 2 characters long' })
    .max(100, { message: 'Display name must not exceed 100 characters' }),
  description: z
    .string()
    .max(500, { message: 'Description must not exceed 500 characters' })
    .optional(),
  permissions: z.string(), // Will be JSON stringified
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, {
      message: 'Color must be a valid hex color (e.g., #dc2626)',
    })
    .optional(),
  icon: z
    .string()
    .max(100, { message: 'Icon must not exceed 100 characters' })
    .optional(),
  sortOrder: z.number().int().min(0).optional(),
}).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const selectRoleSchema = createSelectSchema(roles);

export type InsertRole = z.infer<typeof insertRoleSchema>;
export type Role = typeof roles.$inferSelect;

// ============================================
// BUGS TABLE
// ============================================

export const bugs = pgTable(
  'bugs',
  {
    id: varchar('id', { length: 36 })
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    bugNumber: integer('bug_number').notNull().unique(), // Auto-incrementing bug number (BUG-1234)
    title: text('title').notNull(),
    description: text('description').notNull(),
    stepsToReproduce: text('steps_to_reproduce'),
    expectedBehavior: text('expected_behavior'),
    actualBehavior: text('actual_behavior'),

    // Status and Priority
    status: statusEnum('status').notNull().default('new'),
    priority: priorityEnum('priority').notNull().default('medium'),
    severity: severityEnum('severity').notNull().default('unset'),

    // Relationships
    reporterId: varchar('reporter_id', { length: 36 })
      .notNull()
      .references(() => users.id),
    assigneeId: varchar('assignee_id', { length: 36 }).references(
      () => users.id
    ),

    // Additional Info
    environment: text('environment').notNull().default('staging'),
    projectName: text('project_name').notNull(),
    service: text('service').notNull(), // Now dynamic, not enum
    // serviceType: removed - now stored in custom_fields
    // server: removed
    browser: text('browser'), // e.g., Chrome 120, iOS Safari
    version: text('version'), // App version
    tags: text('tags').array(), // Array of tags

    // Custom Fields - stores dynamic parameter values
    customFields: text('custom_fields'), // JSON string for custom parameter values

    // Timestamps - with timezone support for WIB (GMT+7)
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' })
      .notNull()
      .defaultNow(),
    resolvedAt: timestamp('resolved_at', {
      withTimezone: true,
      mode: 'string',
    }),
    closedAt: timestamp('closed_at', { withTimezone: true, mode: 'string' }),
  },
  (table) => ({
    // Performance indexes
    statusIdx: index('idx_bugs_status').on(table.status),
    priorityIdx: index('idx_bugs_priority').on(table.priority),
    severityIdx: index('idx_bugs_severity').on(table.severity),
    environmentIdx: index('idx_bugs_environment').on(table.environment),
    serviceIdx: index('idx_bugs_service').on(table.service),
    projectNameIdx: index('idx_bugs_project_name').on(table.projectName),
    reporterIdIdx: index('idx_bugs_reporter_id').on(table.reporterId),
    assigneeIdIdx: index('idx_bugs_assignee_id').on(table.assigneeId),
    createdAtIdx: index('idx_bugs_created_at').on(table.createdAt),
    updatedAtIdx: index('idx_bugs_updated_at').on(table.updatedAt),
    statusPriorityIdx: index('idx_bugs_status_priority').on(
      table.status,
      table.priority
    ),
    statusCreatedAtIdx: index('idx_bugs_status_created_at').on(
      table.status,
      table.createdAt
    ),
    assigneeStatusIdx: index('idx_bugs_assignee_status').on(
      table.assigneeId,
      table.status
    ),
    reporterCreatedAtIdx: index('idx_bugs_reporter_created_at').on(
      table.reporterId,
      table.createdAt
    ),
  })
);

export const insertBugSchema = createInsertSchema(bugs, {
  title: z
    .string()
    .min(5, { message: 'Title must be at least 5 characters long' })
    .max(200, { message: 'Title must not exceed 200 characters' }),
  description: z
    .string()
    .min(10, { message: 'Description must be at least 10 characters long' })
    .max(5000, { message: 'Description must not exceed 5000 characters' }),
  stepsToReproduce: z
    .string()
    .max(5000, {
      message: 'Steps to Reproduce must not exceed 5000 characters',
    })
    .optional(),
  expectedBehavior: z
    .string()
    .max(2000, {
      message: 'Expected Behavior must not exceed 2000 characters',
    })
    .optional(),
  actualBehavior: z
    .string()
    .max(2000, { message: 'Actual Behavior must not exceed 2000 characters' })
    .optional(),

  // Status now uses dynamic values from bug_parameters table
  status: z.string().min(1, { message: 'Status is required' }).default('Open'),

  // dynamic dari bug_parameters, BE yang jaga allowed values
  // Required fields - must be selected by user
  priority: z
    .string()
    .min(1, { message: 'Priority is required' })
    .max(100, { message: 'Priority must not exceed 100 characters' }),
  severity: z
    .string()
    .min(1, { message: 'Severity is required' })
    .max(100, { message: 'Severity must not exceed 100 characters' }),
  environment: z
    .string()
    .min(1, { message: 'Environment is required' })
    .max(100, { message: 'Environment must not exceed 100 characters' }),

  projectName: z
    .string()
    .min(1, { message: 'Project Name is required' })
    .max(100, { message: 'Project Name must not exceed 100 characters' }),

  service: z
    .string()
    .min(1, { message: 'Service is required' })
    .max(100, { message: 'Service must not exceed 100 characters' }),

  // serviceType: removed - now stored in custom_fields

  browser: z
    .string()
    .max(100, { message: 'Browser must not exceed 100 characters' })
    .optional(),
  version: z
    .string()
    .max(50, { message: 'Version must not exceed 50 characters' })
    .optional(),
  tags: z.array(z.string()).optional(),
}).omit({
  id: true,
  bugNumber: true, // Backend generates this automatically
  reporterId: true, // Backend injects this from authenticated user session
  createdAt: true,
  updatedAt: true,
  resolvedAt: true,
  closedAt: true,
});

export const selectBugSchema = createSelectSchema(bugs);

export type InsertBug = z.infer<typeof insertBugSchema>;
export type Bug = typeof bugs.$inferSelect;

// ============================================
// COMMENTS TABLE
// ============================================

export const comments = pgTable(
  'comments',
  {
    id: varchar('id', { length: 36 })
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    bugId: varchar('bug_id', { length: 36 })
      .notNull()
      .references(() => bugs.id, { onDelete: 'cascade' }),
    userId: varchar('user_id', { length: 36 })
      .notNull()
      .references(() => users.id),
    content: text('content').notNull(),
    isPinned: integer('is_pinned').notNull().default(0), // 0 = false, 1 = true (SQLite compatibility)
    editedBy: varchar('edited_by', { length: 36 }).references(() => users.id), // Track who last edited
    editCount: integer('edit_count').notNull().default(0), // Count how many times edited
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
    deletedAt: timestamp('deleted_at'), // Soft delete
  },
  (table) => ({
    // Performance indexes
    bugIdIdx: index('idx_comments_bug_id').on(table.bugId),
    userIdIdx: index('idx_comments_user_id').on(table.userId),
    editedByIdx: index('idx_comments_edited_by').on(table.editedBy),
    createdAtIdx: index('idx_comments_created_at').on(table.createdAt),
    bugCreatedIdx: index('idx_comments_bug_created').on(
      table.bugId,
      table.createdAt
    ),
  })
);

export const insertCommentSchema = createInsertSchema(comments, {
  content: z
    .string()
    .min(1, { message: 'Comment cannot be empty' })
    .max(5000, { message: 'Comment must not exceed 5000 characters' }),
}).omit({
  id: true,
  isPinned: true,
  editedBy: true,
  editCount: true,
  createdAt: true,
  updatedAt: true,
  deletedAt: true,
});

export const selectCommentSchema = createSelectSchema(comments);

export type InsertComment = z.infer<typeof insertCommentSchema>;
export type Comment = typeof comments.$inferSelect;

// ============================================
// COMMENT HISTORY TABLE
// ============================================

export const commentHistory = pgTable(
  'comment_history',
  {
    id: varchar('id', { length: 36 })
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    commentId: varchar('comment_id', { length: 36 })
      .notNull()
      .references(() => comments.id, { onDelete: 'cascade' }),
    userId: varchar('user_id', { length: 36 })
      .notNull()
      .references(() => users.id),
    action: varchar('action', { length: 20 }).notNull(), // 'created', 'edited', 'deleted'
    contentBefore: text('content_before'), // Previous content before edit
    contentAfter: text('content_after'), // New content after edit
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => ({
    // Performance indexes
    commentIdIdx: index('idx_comment_history_comment_id').on(table.commentId),
    userIdIdx: index('idx_comment_history_user_id').on(table.userId),
    createdAtIdx: index('idx_comment_history_created_at').on(table.createdAt),
  })
);

export const insertCommentHistorySchema = createInsertSchema(
  commentHistory
).omit({
  id: true,
  createdAt: true,
});

export const selectCommentHistorySchema = createSelectSchema(commentHistory);

export type InsertCommentHistory = z.infer<typeof insertCommentHistorySchema>;
export type CommentHistory = typeof commentHistory.$inferSelect;

// ============================================
// ACTIVITY LOGS TABLE
// ============================================

export const activityLogs = pgTable('activity_logs', {
  id: varchar('id', { length: 36 })
    .primaryKey()
    .default(sql`gen_random_uuid()`),
  bugId: varchar('bug_id', { length: 36 })
    .notNull()
    .references(() => bugs.id, { onDelete: 'cascade' }),
  userId: varchar('user_id', { length: 36 })
    .notNull()
    .references(() => users.id),
  action: text('action').notNull(), // e.g., "created", "updated", "status_changed", "assigned"
  field: text('field'), // Field that changed (e.g., "status", "priority")
  oldValue: text('old_value'),
  newValue: text('new_value'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const insertActivityLogSchema = createInsertSchema(activityLogs).omit({
  id: true,
  createdAt: true,
});

export const selectActivityLogSchema = createSelectSchema(activityLogs);

export type InsertActivityLog = z.infer<typeof insertActivityLogSchema>;
export type ActivityLog = typeof activityLogs.$inferSelect;

// ============================================
// ATTACHMENTS TABLE
// ============================================

export const attachments = pgTable('attachments', {
  id: varchar('id', { length: 36 })
    .primaryKey()
    .default(sql`gen_random_uuid()`),
  bugId: varchar('bug_id', { length: 36 })
    .notNull()
    .references(() => bugs.id, { onDelete: 'cascade' }),
  userId: varchar('user_id', { length: 36 })
    .notNull()
    .references(() => users.id),
  fileName: text('file_name').notNull(),
  fileSize: integer('file_size').notNull(), // in bytes
  fileType: text('file_type').notNull(), // MIME type
  filePath: text('file_path').notNull(), // Storage path or URL
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const insertAttachmentSchema = createInsertSchema(attachments, {
  fileName: z.string().min(1).max(255),
  fileSize: z
    .number()
    .int()
    .positive()
    .max(10 * 1024 * 1024), // Max 10MB
  fileType: z.string().min(1).max(100),
  filePath: z.string().min(1),
}).omit({
  id: true,
  createdAt: true,
});

export const selectAttachmentSchema = createSelectSchema(attachments);

export type InsertAttachment = z.infer<typeof insertAttachmentSchema>;
export type Attachment = typeof attachments.$inferSelect;

// ============================================
// NOTIFICATIONS TABLE
// ============================================

export const notifications = pgTable(
  'notifications',
  {
    id: varchar('id', { length: 36 })
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    userId: varchar('user_id', { length: 36 })
      .notNull()
      .references(() => users.id),
    bugId: varchar('bug_id', { length: 36 }).references(() => bugs.id, {
      onDelete: 'cascade',
    }),
    type: notificationTypeEnum('type').notNull(),
    title: text('title').notNull(),
    message: text('message').notNull(),
    isRead: integer('is_read').notNull().default(0), // 0 = unread, 1 = read
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => ({
    // Performance indexes
    userIdIdx: index('idx_notifications_user_id').on(table.userId),
    isReadIdx: index('idx_notifications_is_read').on(table.isRead),
    createdAtIdx: index('idx_notifications_created_at').on(table.createdAt),
    userCreatedIdx: index('idx_notifications_user_created').on(
      table.userId,
      table.createdAt
    ),
    userUnreadIdx: index('idx_notifications_user_unread').on(
      table.userId,
      table.isRead,
      table.createdAt
    ),
  })
);

export const insertNotificationSchema = createInsertSchema(notifications, {
  title: z.string().min(1).max(200),
  message: z.string().min(1).max(1000),
}).omit({
  id: true,
  isRead: true,
  createdAt: true,
});

export const selectNotificationSchema = createSelectSchema(notifications);

export type InsertNotification = z.infer<typeof insertNotificationSchema>;
export type Notification = typeof notifications.$inferSelect;

// ============================================
// NOTIFICATION LOGS TABLE
// ============================================

export const notificationLogs = pgTable('notification_logs', {
  id: serial('id').primaryKey(),
  notificationId: varchar('notification_id', { length: 36 }).references(
    () => notifications.id,
    {
      onDelete: 'cascade',
    }
  ),
  eventType: varchar('event_type', { length: 50 }).notNull(), // 'created', 'sent', 'read', 'error'
  status: varchar('status', { length: 20 }).notNull(), // 'success', 'failed', 'pending'
  message: text('message'),
  details: jsonb('details'), // Store additional metadata
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const insertNotificationLogSchema = createInsertSchema(
  notificationLogs,
  {
    eventType: z.string().min(1).max(50),
    status: z.string().min(1).max(20),
    message: z.string().optional(),
  }
).omit({
  id: true,
  createdAt: true,
});

export const selectNotificationLogSchema = createSelectSchema(notificationLogs);

export type InsertNotificationLog = z.infer<typeof insertNotificationLogSchema>;
export type NotificationLog = typeof notificationLogs.$inferSelect;

// ============================================
// EMAIL LOGS TABLE
// ============================================

export const emailStatusEnum = pgEnum('email_status', [
  'sent',
  'delivered',
  'bounced',
  'complained',
  'failed',
]);

export const emailLogs = pgTable(
  'email_logs',
  {
    id: serial('id').primaryKey(),
    recipientEmail: text('recipient_email').notNull(),
    recipientName: text('recipient_name').notNull(),
    subject: text('subject').notNull(),
    notificationType: text('notification_type').notNull(),
    status: emailStatusEnum('status').notNull(),
    messageId: text('message_id'),
    errorMessage: text('error_message'),
    sentAt: timestamp('sent_at').notNull(),
    deliveredAt: timestamp('delivered_at'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => ({
    recipientEmailIdx: index('idx_email_logs_recipient_email').on(
      table.recipientEmail
    ),
    statusIdx: index('idx_email_logs_status').on(table.status),
    sentAtIdx: index('idx_email_logs_sent_at').on(table.sentAt),
    messageIdIdx: index('idx_email_logs_message_id').on(table.messageId),
  })
);

export const insertEmailLogSchema = createInsertSchema(emailLogs, {
  recipientEmail: z.string().email(),
  recipientName: z.string().min(1).max(100),
  subject: z.string().min(1).max(200),
  notificationType: z.string().min(1).max(50),
  status: z.enum(['sent', 'delivered', 'bounced', 'complained', 'failed']),
  messageId: z.string().optional(),
  errorMessage: z.string().optional(),
}).omit({
  id: true,
  createdAt: true,
});

export const selectEmailLogSchema = createSelectSchema(emailLogs);

export type InsertEmailLog = z.infer<typeof insertEmailLogSchema>;
export type EmailLog = typeof emailLogs.$inferSelect;

// ============================================
// SECURITY MONITORING TABLES
// ============================================

export const incidentStatusEnum = pgEnum('incident_status', [
  'open',
  'investigating',
  'resolved',
  'closed',
]);

export const incidentTypeEnum = pgEnum('incident_type', [
  'unauthorized_access',
  'data_breach',
  'malware',
  'ddos',
  'sql_injection',
  'xss',
  'csrf',
  'brute_force',
  'other',
]);

export const vulnerabilityStatusEnum = pgEnum('vulnerability_status', [
  'open',
  'acknowledged',
  'in_progress',
  'fixed',
  'wont_fix',
  'false_positive',
]);

export const vulnerabilitySeverityEnum = pgEnum('vulnerability_severity', [
  'critical',
  'high',
  'medium',
  'low',
  'info',
]);

// Security Incidents Table
export const securityIncidents = pgTable('security_incidents', {
  id: text('id')
    .primaryKey()
    .default(sql`gen_random_uuid()`),
  type: incidentTypeEnum('type').notNull(),
  severity: vulnerabilitySeverityEnum('severity').notNull(),
  status: incidentStatusEnum('status').notNull().default('open'),
  title: text('title').notNull(),
  description: text('description').notNull(),
  affectedComponent: text('affected_component'),
  detectedBy: text('detected_by').notNull(),
  detectedAt: timestamp('detected_at').notNull().defaultNow(),
  acknowledgedBy: text('acknowledged_by'),
  acknowledgedAt: timestamp('acknowledged_at'),
  resolvedBy: text('resolved_by'),
  resolvedAt: timestamp('resolved_at'),
  resolution: text('resolution'),
  impact: text('impact'),
  metadata: text('metadata'), // JSON string for additional data
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const insertSecurityIncidentSchema = createInsertSchema(
  securityIncidents,
  {
    type: z.enum([
      'unauthorized_access',
      'data_breach',
      'malware',
      'ddos',
      'sql_injection',
      'xss',
      'csrf',
      'brute_force',
      'other',
    ]),
    severity: z.enum(['critical', 'high', 'medium', 'low', 'info']),
    title: z.string().min(1).max(200),
    description: z.string().min(1),
  }
).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const selectSecurityIncidentSchema =
  createSelectSchema(securityIncidents);

export type InsertSecurityIncident = z.infer<
  typeof insertSecurityIncidentSchema
>;
export type SecurityIncident = typeof securityIncidents.$inferSelect;

// Vulnerabilities Table
export const vulnerabilities = pgTable('vulnerabilities', {
  id: text('id')
    .primaryKey()
    .default(sql`gen_random_uuid()`),
  title: text('title').notNull(),
  description: text('description').notNull(),
  severity: vulnerabilitySeverityEnum('severity').notNull(),
  status: vulnerabilityStatusEnum('status').notNull().default('open'),
  cveId: text('cve_id'), // CVE identifier (e.g., CVE-2024-12345)
  cweId: text('cwe_id'), // CWE identifier (e.g., CWE-79)
  cvssScore: text('cvss_score'), // CVSS v3.1 score (e.g., "9.8")
  affectedPackage: text('affected_package'), // NPM package name
  affectedVersion: text('affected_version'), // Vulnerable version
  fixVersion: text('fix_version'), // Fixed version
  source: text('source').notNull(), // 'snyk', 'npm_audit', 'manual', 'owasp_zap'
  discoveredAt: timestamp('discovered_at').notNull().defaultNow(),
  acknowledgedBy: text('acknowledged_by'),
  acknowledgedAt: timestamp('acknowledged_at'),
  fixedBy: text('fixed_by'),
  fixedAt: timestamp('fixed_at'),
  fixNotes: text('fix_notes'),
  metadata: text('metadata'), // JSON string for additional data
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const insertVulnerabilitySchema = createInsertSchema(vulnerabilities, {
  title: z.string().min(1).max(200),
  description: z.string().min(1),
  severity: z.enum(['critical', 'high', 'medium', 'low', 'info']),
  source: z.string().min(1),
}).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const selectVulnerabilitySchema = createSelectSchema(vulnerabilities);

export type InsertVulnerability = z.infer<typeof insertVulnerabilitySchema>;
export type Vulnerability = typeof vulnerabilities.$inferSelect;

// ============================================
// BUG PARAMETERS TABLE
// ============================================

export const parameterTypeEnum = pgEnum('parameter_type', [
  'select',
  'text',
  'textarea',
  'multiselect',
  'number', // Phase 7B: numeric inputs with validation
  'date', // Phase 7C: date picker (YYYY-MM-DD)
  'datetime', // Phase 7C: datetime picker with time
]);

export const bugParameters = pgTable('bug_parameters', {
  id: varchar('id', { length: 36 })
    .primaryKey()
    .default(sql`gen_random_uuid()`),
  field: text('field').notNull().unique(), // e.g., 'service', 'projectName', 'browser'
  fieldLabel: text('field_label').notNull(), // e.g., 'Service Type', 'Project Name'
  type: parameterTypeEnum('type').notNull().default('text'), // 'select', 'text', 'textarea', 'multiselect', 'number'
  options: text('options').array(), // Array of options for select/multiselect
  minValue: integer('min_value'), // Minimum value for number type
  maxValue: integer('max_value'), // Maximum value for number type
  required: integer('required').notNull().default(0), // 0 = optional, 1 = required
  placeholder: text('placeholder'), // Placeholder text for input
  helpText: text('help_text'), // Help text to display
  order: integer('order').notNull().default(100), // Display order in form
  isActive: integer('is_active').notNull().default(1), // 0 = inactive, 1 = active
  isSystemField: integer('is_system_field').notNull().default(0), // 0 = user-defined, 1 = system field (cannot be deleted)
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const insertBugParameterSchema = createInsertSchema(bugParameters, {
  field: z
    .string()
    .min(1, { message: 'Field name is required' })
    .max(50, { message: 'Field name must not exceed 50 characters' })
    .regex(/^[a-zA-Z_][a-zA-Z0-9_]*$/, {
      message:
        'Field name must start with a letter or underscore and contain only letters, numbers, and underscores',
    }),
  fieldLabel: z
    .string()
    .min(1, { message: 'Field label is required' })
    .max(100, { message: 'Field label must not exceed 100 characters' }),
  type: z.enum([
    'select',
    'text',
    'textarea',
    'multiselect',
    'number',
    'date',
    'datetime',
  ]),
  options: z.array(z.string()).optional(),
  minValue: z.number().int().optional(),
  maxValue: z.number().int().optional(),
  placeholder: z
    .string()
    .max(100, { message: 'Placeholder must not exceed 100 characters' })
    .optional(),
  helpText: z
    .string()
    .max(500, { message: 'Help text must not exceed 500 characters' })
    .optional(),
  order: z.number().int().min(0).optional(),
}).omit({
  id: true,
  isActive: true,
  isSystemField: true,
  createdAt: true,
  updatedAt: true,
});

export const selectBugParameterSchema = createSelectSchema(bugParameters);

export type InsertBugParameter = z.infer<typeof insertBugParameterSchema>;
export type BugParameter = typeof bugParameters.$inferSelect;

// ============================================
// TELEGRAM LOGS TABLE
// ============================================

export const telegramLogs = pgTable(
  'telegram_logs',
  {
    id: serial('id').primaryKey(),
    telegramUserId: text('telegram_user_id'),
    telegramChatId: text('telegram_chat_id'),
    userId: varchar('user_id', { length: 36 }).references(() => users.id),
    messageType: text('message_type').notNull(),
    messageText: text('message_text').notNull(),
    status: text('status').notNull(),
    messageId: text('message_id'),
    errorMessage: text('error_message'),
    retryCount: integer('retry_count').default(0),
    sentAt: timestamp('sent_at'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => ({
    userIdIdx: index('idx_telegram_logs_user_id').on(table.userId),
    statusIdx: index('idx_telegram_logs_status').on(table.status),
    messageTypeIdx: index('idx_telegram_logs_message_type').on(
      table.messageType
    ),
    sentAtIdx: index('idx_telegram_logs_sent_at').on(table.sentAt),
    telegramUserIdIdx: index('idx_telegram_logs_telegram_user_id').on(
      table.telegramUserId
    ),
  })
);

export const insertTelegramLogSchema = createInsertSchema(telegramLogs, {
  telegramUserId: z.string().optional(),
  telegramChatId: z.string().optional(),
  messageType: z.string().min(1).max(50),
  messageText: z.string().min(1),
  status: z.string().min(1).max(20),
  messageId: z.string().optional(),
  errorMessage: z.string().optional(),
  retryCount: z.number().int().min(0).optional(),
}).omit({
  id: true,
  createdAt: true,
});

export const selectTelegramLogSchema = createSelectSchema(telegramLogs);

export type InsertTelegramLog = z.infer<typeof insertTelegramLogSchema>;
export type TelegramLog = typeof telegramLogs.$inferSelect;

// ============================================
// TELEGRAM PROVIDER SETTINGS TABLE
// ============================================

export const telegramProviderSettings = pgTable('telegram_provider_settings', {
  id: serial('id').primaryKey(),
  botToken: text('bot_token'),
  botUsername: text('bot_username'),
  webhookUrl: text('webhook_url'),
  isActive: integer('is_active').default(1),
  maxRetries: integer('max_retries').default(3),
  retryDelaySeconds: integer('retry_delay_seconds').default(30),
  rateLimitPerMinute: integer('rate_limit_per_minute').default(30),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
  updatedBy: varchar('updated_by', { length: 36 }).references(() => users.id),
});

export const insertTelegramProviderSettingsSchema = createInsertSchema(
  telegramProviderSettings,
  {
    botToken: z.string().optional(),
    botUsername: z.string().optional(),
    webhookUrl: z.string().optional(),
    isActive: z.number().int().min(0).max(1).optional(),
    maxRetries: z.number().int().min(1).max(10).optional(),
    retryDelaySeconds: z.number().int().min(5).max(300).optional(),
    rateLimitPerMinute: z.number().int().min(1).max(100).optional(),
  }
).omit({
  id: true,
  updatedAt: true,
});

export const selectTelegramProviderSettingsSchema = createSelectSchema(
  telegramProviderSettings
);

export type InsertTelegramProviderSettings = z.infer<
  typeof insertTelegramProviderSettingsSchema
>;
export type TelegramProviderSettings =
  typeof telegramProviderSettings.$inferSelect;

// ============================================
// TELEGRAM NOTIFICATION SETTINGS TABLE
// ============================================

export const telegramNotificationSettings = pgTable(
  'telegram_notification_settings',
  {
    id: serial('id').primaryKey(),
    userId: varchar('user_id', { length: 36 })
      .references(() => users.id)
      .notNull(),
    bugAssigned: integer('bug_assigned').default(1),
    bugStatusChanged: integer('bug_status_changed').default(1), // Status Dev Changed
    bugStatusQaChanged: integer('bug_status_qa_changed').default(1), // Status QA Changed
    bugCommented: integer('bug_commented').default(1),
    bugCreated: integer('bug_created').default(0),
    bugUpdated: integer('bug_updated').default(0),
    telegramEnabled: integer('telegram_enabled').default(1),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => ({
    userIdIdx: index('idx_telegram_notification_settings_user_id').on(
      table.userId
    ),
    userIdUnique: uniqueIndex(
      'idx_telegram_notification_settings_user_id_unique'
    ).on(table.userId),
  })
);

export const insertTelegramNotificationSettingsSchema = createInsertSchema(
  telegramNotificationSettings,
  {
    userId: z.string().min(1).max(36),
    bugAssigned: z.number().int().min(0).max(1).optional(),
    bugStatusChanged: z.number().int().min(0).max(1).optional(), // Status Dev Changed
    bugStatusQaChanged: z.number().int().min(0).max(1).optional(), // Status QA Changed
    bugCommented: z.number().int().min(0).max(1).optional(),
    bugCreated: z.number().int().min(0).max(1).optional(),
    bugUpdated: z.number().int().min(0).max(1).optional(),
    telegramEnabled: z.number().int().min(0).max(1).optional(),
  }
).omit({
  id: true,
  updatedAt: true,
});

export const selectTelegramNotificationSettingsSchema = createSelectSchema(
  telegramNotificationSettings
);

export type InsertTelegramNotificationSettings = z.infer<
  typeof insertTelegramNotificationSettingsSchema
>;
export type TelegramNotificationSettings =
  typeof telegramNotificationSettings.$inferSelect;

// ============================================
// EMAIL PROVIDER SETTINGS TABLE
// ============================================

export const emailProviderSettings = pgTable('email_provider_settings', {
  id: serial('id').primaryKey(),
  provider: varchar('provider', { length: 20 }).default('smtp'),
  smtpHost: varchar('smtp_host', { length: 255 }),
  smtpPort: integer('smtp_port').default(587),
  smtpSecure: integer('smtp_secure').default(0), // 0 = false, 1 = true
  smtpUser: varchar('smtp_user', { length: 255 }),
  smtpPass: varchar('smtp_pass', { length: 255 }),
  apiKey: text('api_key'), // For MailerSend or other API providers
  mailersendBaseUrl: varchar('mailersend_base_url', { length: 255 }).default(
    'https://api.mailersend.com/v1'
  ),
  mailersendFromEmail: varchar('mailersend_from_email', { length: 255 }),
  mailersendFromName: varchar('mailersend_from_name', { length: 255 }).default(
    'TrackWise'
  ),
  mailersendTemplateBugAssigned: varchar('mailersend_template_bug_assigned', {
    length: 255,
  }),
  mailersendTemplateBugStatusChanged: varchar(
    'mailersend_template_bug_status_changed',
    { length: 255 }
  ),
  mailersendTemplateBugCommented: varchar('mailersend_template_bug_commented', {
    length: 255,
  }),
  mailersendTemplateBugCreated: varchar('mailersend_template_bug_created', {
    length: 255,
  }),
  mailersendTemplateBugUpdated: varchar('mailersend_template_bug_updated', {
    length: 255,
  }),
  mailersendTemplateTestEmail: varchar('mailersend_template_test_email', {
    length: 255,
  }),
  fromEmail: varchar('from_email', { length: 255 }),
  fromName: varchar('from_name', { length: 255 }),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
  updatedBy: varchar('updated_by', { length: 36 }).references(() => users.id),
});

export const insertEmailProviderSettingsSchema = createInsertSchema(
  emailProviderSettings,
  {
    provider: z.enum(['smtp', 'mailersend', 'sendgrid', 'ses']).optional(),
    smtpHost: z.string().optional(),
    smtpPort: z.number().int().min(1).max(65535).optional(),
    smtpSecure: z.number().int().min(0).max(1).optional(),
    smtpUser: z.string().optional(),
    smtpPass: z.string().optional(),
    apiKey: z.string().optional(),
    mailersendBaseUrl: z.string().url().optional(),
    mailersendFromEmail: z.string().email().optional(),
    mailersendFromName: z.string().min(1).max(100).optional(),
    mailersendTemplateBugAssigned: z.string().optional(),
    mailersendTemplateBugStatusChanged: z.string().optional(),
    mailersendTemplateBugCommented: z.string().optional(),
    mailersendTemplateBugCreated: z.string().optional(),
    mailersendTemplateBugUpdated: z.string().optional(),
    mailersendTemplateTestEmail: z.string().optional(),
    fromEmail: z.string().email().optional(),
    fromName: z.string().min(1).max(100).optional(),
  }
).omit({
  id: true,
  updatedAt: true,
});

export const selectEmailProviderSettingsSchema = createSelectSchema(
  emailProviderSettings
);

export type InsertEmailProviderSettings = z.infer<
  typeof insertEmailProviderSettingsSchema
>;
export type EmailProviderSettings = typeof emailProviderSettings.$inferSelect;

// ============================================
// EMAIL TEMPLATES TABLE
// ============================================

export const emailTemplates = pgTable('email_templates', {
  id: serial('id').primaryKey(),
  unifiedSubject: text('unified_subject').default(
    'TrackWISE — Bug Notification: {bug_title}'
  ),
  unifiedBody: text('unified_body'),
  unifiedText: text('unified_text'),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
  updatedBy: varchar('updated_by', { length: 36 }).references(() => users.id),
});

export const insertEmailTemplatesSchema = createInsertSchema(emailTemplates, {
  unifiedSubject: z.string().min(1).max(200).optional(),
  unifiedBody: z.string().optional(),
  unifiedText: z.string().optional(),
}).omit({
  id: true,
  updatedAt: true,
});

export const selectEmailTemplatesSchema = createSelectSchema(emailTemplates);

export type InsertEmailTemplates = z.infer<typeof insertEmailTemplatesSchema>;
export type EmailTemplates = typeof emailTemplates.$inferSelect;

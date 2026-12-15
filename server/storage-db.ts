import { db } from './db';
import { eq, and, or, ilike, desc, sql, inArray, asc } from 'drizzle-orm';
import {
  users,
  bugs,
  comments,
  commentHistory,
  activityLogs,
  attachments,
  notifications,
  type User,
  type InsertUser,
  type Bug,
  type InsertBug,
  type Comment,
  type InsertComment,
  type CommentHistory,
  type InsertCommentHistory,
  type ActivityLog,
  type InsertActivityLog,
  type Attachment,
  type InsertAttachment,
  type Notification,
  type InsertNotification,
} from '../shared/schema';
import bcrypt from 'bcryptjs';
import { getSeedPassword } from './utils/seed.utils';
import { logger } from './services/logging';

// ============================================
// DATABASE STORAGE IMPLEMENTATION
// ============================================

export class DatabaseStorage {
  // ============================================
  // USER METHODS
  // ============================================

  async getUser(id: string): Promise<User | undefined> {
    const result = await db
      .select()
      .from(users)
      .where(eq(users.id, id))
      .limit(1);
    return result[0];
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    const result = await db
      .select()
      .from(users)
      .where(eq(users.username, username))
      .limit(1);
    return result[0];
  }

  async getUserById(id: number): Promise<User | undefined> {
    const result = await db
      .select()
      .from(users)
      .where(eq(users.id, id.toString()))
      .limit(1);
    return result[0];
  }

  async getUserByEmail(email: string): Promise<User | undefined> {
    const result = await db
      .select()
      .from(users)
      .where(eq(users.email, email))
      .limit(1);
    return result[0];
  }

  async createUser(insertUser: InsertUser): Promise<User> {
    // Hash password before storing
    const hashedPassword = await bcrypt.hash(insertUser.password, 10);

    const result = await db
      .insert(users)
      .values({
        ...insertUser,
        password: hashedPassword,
      })
      .returning();

    return result[0];
  }

  async getAllUsers(): Promise<User[]> {
    return await db.select().from(users);
  }

  async updateUser(
    id: string,
    data: Partial<InsertUser> & { profilePicture?: string }
  ): Promise<User> {
    // If password is being updated, hash it
    if (data.password) {
      const salt = await bcrypt.genSalt(10);
      data.password = await bcrypt.hash(data.password, salt);
    }

    const result = await db
      .update(users)
      .set({
        ...data,
        updatedAt: new Date(),
      })
      .where(eq(users.id, id))
      .returning();

    return result[0];
  }

  async deleteUser(id: string): Promise<void> {
    await db.delete(users).where(eq(users.id, id));
  }

  async verifyPassword(
    usernameOrEmail: string,
    password: string
  ): Promise<User | null> {
    // Try to find user by username first, then by email
    let user = await this.getUserByUsername(usernameOrEmail);
    if (!user) {
      user = await this.getUserByEmail(usernameOrEmail);
    }
    if (!user) {
      logger.info('User not found during password verification', 'auth', {
        identifier: usernameOrEmail,
      });
      return null;
    }

    const isValid = await bcrypt.compare(password, user.password);
    if (!isValid) {
      logger.info('Invalid password during verification', 'auth', {
        userId: user.id,
      });
      return null;
    }

    return user;
  }

  async updatePassword(id: string, newPassword: string): Promise<void> {
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(newPassword, salt);

    await db
      .update(users)
      .set({
        password: hashedPassword,
        updatedAt: new Date(),
      })
      .where(eq(users.id, id));
  }

  // ============================================
  // BUG METHODS
  // ============================================

  async getAllBugsWithUsers(filters?: {
    status?: string;
    priority?: string;
    severity?: string;
    environment?: string;
    service?: string;
    projectName?: string;
    assigneeId?: string;
    reporterId?: string;
    myBugsOnly?: string | boolean;
    currentUserId?: string; // For myBugsOnly filter
    dateFrom?: string;
    dateTo?: string;
    search?: string;
    [key: string]: any; // Allow dynamic custom field filters
  }): Promise<Array<Bug & { reporter?: User; assignee?: User }>> {
    let query = db
      .select({
        // Bug fields
        id: bugs.id,
        bugNumber: bugs.bugNumber,
        title: bugs.title,
        description: bugs.description,
        stepsToReproduce: bugs.stepsToReproduce,
        expectedBehavior: bugs.expectedBehavior,
        actualBehavior: bugs.actualBehavior,
        status: bugs.status,
        priority: bugs.priority,
        severity: bugs.severity,
        reporterId: bugs.reporterId,
        assigneeId: bugs.assigneeId,
        environment: bugs.environment,
        projectName: bugs.projectName,
        service: bugs.service,
        browser: bugs.browser,
        version: bugs.version,
        tags: bugs.tags,
        customFields: bugs.customFields,
        createdAt: bugs.createdAt,
        updatedAt: bugs.updatedAt,
        resolvedAt: bugs.resolvedAt,
        closedAt: bugs.closedAt,
        // Reporter user fields
        reporter_id: users.id,
        reporter_username: users.username,
        reporter_fullName: users.fullName,
        reporter_email: users.email,
        // Assignee user fields (left join, so can be null)
        assignee_id: users.id, // This will be aliased
        assignee_username: users.username,
        assignee_fullName: users.fullName,
        assignee_email: users.email,
      })
      .from(bugs)
      .leftJoin(users, eq(bugs.reporterId, users.id));

    const conditions: any[] = [];

    // Standard filter keys that are handled by SQL
    const standardFilterKeys = [
      'status',
      'priority',
      'severity',
      'environment',
      'service',
      'projectName',
      'assigneeId',
      'reporterId',
      'myBugsOnly',
      'dateFrom',
      'dateTo',
      'search',
      'server',
    ];

    if (filters?.status && filters.status !== 'all') {
      // Handle comma-separated values for multiple statuses
      const statusValues = filters.status.split(',').map((s) => s.trim());
      if (statusValues.length === 1) {
        conditions.push(eq(bugs.status, statusValues[0] as any));
      } else {
        // Use OR conditions instead of inArray for enum columns
        const statusConditions = statusValues.map((status) =>
          eq(bugs.status, status as any)
        );
        conditions.push(or(...statusConditions));
      }
    }

    if (filters?.priority && filters.priority !== 'all') {
      // Handle comma-separated values for multiple priorities
      const priorityValues = filters.priority.split(',').map((p) => p.trim());
      if (priorityValues.length === 1) {
        conditions.push(eq(bugs.priority, priorityValues[0] as any));
      } else {
        // Use OR conditions instead of inArray for enum columns
        const priorityConditions = priorityValues.map((priority) =>
          eq(bugs.priority, priority as any)
        );
        conditions.push(or(...priorityConditions));
      }
    }

    if (filters?.severity && filters.severity !== 'all') {
      // Handle comma-separated values for multiple severities
      const severityValues = filters.severity.split(',').map((s) => s.trim());
      if (severityValues.length === 1) {
        conditions.push(eq(bugs.severity, severityValues[0] as any));
      } else {
        // Use OR conditions instead of inArray for enum columns
        const severityConditions = severityValues.map((severity) =>
          eq(bugs.severity, severity as any)
        );
        conditions.push(or(...severityConditions));
      }
    }

    if (filters?.environment && filters.environment !== 'all') {
      // Handle comma-separated values for multiple environments
      const environmentValues = filters.environment
        .split(',')
        .map((e) => e.trim());
      if (environmentValues.length === 1) {
        conditions.push(eq(bugs.environment, environmentValues[0] as any));
      } else {
        conditions.push(inArray(bugs.environment, environmentValues as any));
      }
    }

    if (filters?.service && filters.service !== 'all') {
      // Handle comma-separated values for multiple services
      const serviceValues = filters.service.split(',').map((s) => s.trim());
      if (serviceValues.length === 1) {
        conditions.push(eq(bugs.service, serviceValues[0] as any));
      } else {
        conditions.push(inArray(bugs.service, serviceValues as any));
      }
    }

    if (filters?.projectName && filters.projectName !== 'all') {
      // Handle comma-separated values for multiple project names
      const projectValues = filters.projectName.split(',').map((p) => p.trim());
      if (projectValues.length === 1) {
        conditions.push(eq(bugs.projectName, projectValues[0] as any));
      } else {
        conditions.push(inArray(bugs.projectName, projectValues as any));
      }
    }

    if (filters?.assigneeId) {
      if (filters.assigneeId === 'unassigned') {
        conditions.push(sql`${bugs.assigneeId} IS NULL`);
      } else if (filters.assigneeId !== 'all') {
        conditions.push(eq(bugs.assigneeId, filters.assigneeId));
      }
    }

    if (filters?.reporterId && filters.reporterId !== 'all') {
      conditions.push(eq(bugs.reporterId, filters.reporterId));
    }

    if (filters?.myBugsOnly === 'true' || filters?.myBugsOnly === true) {
      // Filter bugs assigned to or reported by current user
      if (filters.currentUserId) {
        conditions.push(
          or(
            eq(bugs.assigneeId, filters.currentUserId),
            eq(bugs.reporterId, filters.currentUserId)
          )
        );
      }
    }

    if (filters?.dateFrom) {
      conditions.push(sql`${bugs.createdAt} >= ${new Date(filters.dateFrom)}`);
    }

    if (filters?.dateTo) {
      conditions.push(sql`${bugs.createdAt} <= ${new Date(filters.dateTo)}`);
    }

    if (filters?.search) {
      conditions.push(
        or(
          ilike(bugs.title, `%${filters.search}%`),
          ilike(bugs.description, `%${filters.search}%`),
          ilike(bugs.id, `%${filters.search}%`),
          sql`CAST(${bugs.bugNumber} AS TEXT) ILIKE ${'%' + filters.search + '%'}`,
          // Search in customFields JSON for sheetRowId (for bugs imported from sheets)
          // Support multiple variations of the field name
          sql`CAST(${bugs.customFields}->>'sheetRowId' AS TEXT) ILIKE ${'%' + filters.search + '%'}`,
          sql`CAST(${bugs.customFields}->>'sheet_row_id' AS TEXT) ILIKE ${'%' + filters.search + '%'}`,
          sql`CAST(${bugs.customFields}->>'externalId' AS TEXT) ILIKE ${'%' + filters.search + '%'}`,
          sql`CAST(${bugs.customFields}->>'sheetId' AS TEXT) ILIKE ${'%' + filters.search + '%'}`,
          sql`CAST(${bugs.customFields}->>'rowId' AS TEXT) ILIKE ${'%' + filters.search + '%'}`
        )
      );
    }

    if (conditions.length > 0) {
      query = query.where(and(...conditions)) as any;
    }

    const result = await query.orderBy(desc(bugs.createdAt));

    // Transform the flat result into nested objects
    const bugsWithUsers = result.map((row: any) => ({
      // Bug data
      id: row.id,
      bugNumber: row.bugNumber,
      title: row.title,
      description: row.description,
      stepsToReproduce: row.stepsToReproduce,
      expectedBehavior: row.expectedBehavior,
      actualBehavior: row.actualBehavior,
      status: row.status,
      priority: row.priority,
      severity: row.severity,
      reporterId: row.reporterId,
      assigneeId: row.assigneeId,
      environment: row.environment,
      projectName: row.projectName,
      service: row.service,
      browser: row.browser,
      version: row.version,
      tags: row.tags,
      customFields: row.customFields,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      resolvedAt: row.resolvedAt,
      closedAt: row.closedAt,
      // Nested user objects
      reporter: row.reporter_id
        ? {
            id: row.reporter_id,
            username: row.reporter_username,
            fullName: row.reporter_fullName,
            email: row.reporter_email,
          }
        : undefined,
      assignee: row.assignee_id
        ? {
            id: row.assignee_id,
            username: row.assignee_username,
            fullName: row.assignee_fullName,
            email: row.assignee_email,
          }
        : undefined,
    }));

    // Filter by custom fields (client-side since they're stored as JSON)
    if (filters) {
      const customFilterKeys = Object.keys(filters).filter(
        (key) => !standardFilterKeys.includes(key)
      );

      if (customFilterKeys.length > 0) {
        return bugsWithUsers.filter((bug) => {
          const customFields = bug.customFields
            ? JSON.parse(bug.customFields as string)
            : {};

          return customFilterKeys.every((key: string) => {
            // Handle number range filters (e.g., priority_score_min, priority_score_max)
            if (key.endsWith('_min') || key.endsWith('_max')) {
              const baseKey = key.replace(/_min$|_max$/, '');
              const bugValue = customFields[baseKey];

              // Skip if field doesn't exist in bug
              if (bugValue === undefined || bugValue === null) return false;

              const numValue = Number(bugValue);
              if (isNaN(numValue)) return false;

              if (key.endsWith('_min')) {
                const minValue = Number(filters[key]);
                return numValue >= minValue;
              } else {
                const maxValue = Number(filters[key]);
                return numValue <= maxValue;
              }
            }

            // Handle date range filters (e.g., release_date_after, release_date_before)
            if (key.endsWith('_after') || key.endsWith('_before')) {
              const baseKey = key.replace(/_after$|_before$/, '');
              const bugValue = customFields[baseKey];

              // Skip if field doesn't exist in bug
              if (!bugValue) return false;

              const bugDate = new Date(bugValue);
              if (isNaN(bugDate.getTime())) return false;

              const filterDate = new Date(filters[key] as string);
              if (isNaN(filterDate.getTime())) return false;

              if (key.endsWith('_after')) {
                return bugDate >= filterDate;
              } else {
                return bugDate <= filterDate;
              }
            }

            // Handle standard custom field filters (select, multiselect)
            const filterValues: string[] = filters[key]?.split(',') || [];
            if (filterValues.length === 0) return true;

            const bugValue = customFields[key];
            if (!bugValue) return false;

            // Handle array values (multiselect)
            if (Array.isArray(bugValue)) {
              return filterValues.some((fv: string) =>
                (bugValue as string[]).includes(fv)
              );
            }

            // Handle single value
            return filterValues.includes(bugValue as string);
          });
        }) as any;
      }
    }

    return bugsWithUsers as any;
  }

  async getAllBugs(filters?: {
    status?: string;
    priority?: string;
    severity?: string;
    environment?: string;
    service?: string;
    projectName?: string;
    assigneeId?: string;
    reporterId?: string;
    myBugsOnly?: string | boolean;
    currentUserId?: string; // For myBugsOnly filter
    dateFrom?: string;
    dateTo?: string;
    search?: string;
    [key: string]: any; // Allow dynamic custom field filters
  }): Promise<Bug[]> {
    // Use the optimized method and strip user data for backward compatibility
    const bugsWithUsers = await this.getAllBugsWithUsers(filters);
    return bugsWithUsers.map(({ reporter, assignee, ...bug }) => bug);
  }

  async getBugWithUsers(
    id: string
  ): Promise<(Bug & { reporter?: User; assignee?: User }) | undefined> {
    const result = await db
      .select({
        // Bug fields
        id: bugs.id,
        bugNumber: bugs.bugNumber,
        title: bugs.title,
        description: bugs.description,
        stepsToReproduce: bugs.stepsToReproduce,
        expectedBehavior: bugs.expectedBehavior,
        actualBehavior: bugs.actualBehavior,
        status: bugs.status,
        priority: bugs.priority,
        severity: bugs.severity,
        reporterId: bugs.reporterId,
        assigneeId: bugs.assigneeId,
        environment: bugs.environment,
        projectName: bugs.projectName,
        service: bugs.service,
        browser: bugs.browser,
        version: bugs.version,
        tags: bugs.tags,
        customFields: bugs.customFields,
        createdAt: bugs.createdAt,
        updatedAt: bugs.updatedAt,
        resolvedAt: bugs.resolvedAt,
        closedAt: bugs.closedAt,
        // Reporter user fields
        reporter_id: users.id,
        reporter_username: users.username,
        reporter_fullName: users.fullName,
        reporter_email: users.email,
        // Assignee user fields
        assignee_id: users.id,
        assignee_username: users.username,
        assignee_fullName: users.fullName,
        assignee_email: users.email,
      })
      .from(bugs)
      .leftJoin(users, eq(bugs.reporterId, users.id))
      .where(eq(bugs.id, id))
      .limit(1);

    if (result.length === 0) return undefined;

    const row = result[0];
    return {
      // Bug data
      id: row.id,
      bugNumber: row.bugNumber,
      title: row.title,
      description: row.description,
      stepsToReproduce: row.stepsToReproduce,
      expectedBehavior: row.expectedBehavior,
      actualBehavior: row.actualBehavior,
      status: row.status,
      priority: row.priority,
      severity: row.severity,
      reporterId: row.reporterId,
      assigneeId: row.assigneeId,
      environment: row.environment,
      projectName: row.projectName,
      service: row.service,
      browser: row.browser,
      version: row.version,
      tags: row.tags,
      customFields: row.customFields,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      resolvedAt: row.resolvedAt,
      closedAt: row.closedAt,
      // Nested user objects
      reporter: row.reporter_id
        ? {
            id: row.reporter_id,
            username: row.reporter_username,
            fullName: row.reporter_fullName,
            email: row.reporter_email,
          }
        : undefined,
      assignee: row.assignee_id
        ? {
            id: row.assignee_id,
            username: row.assignee_username,
            fullName: row.assignee_fullName,
            email: row.assignee_email,
          }
        : undefined,
    } as any;
  }

  async getBugByNumber(bugNumber: number): Promise<Bug | undefined> {
    const result = await db
      .select()
      .from(bugs)
      .where(eq(bugs.bugNumber, bugNumber))
      .limit(1);
    return result[0];
  }

  async getBug(id: string): Promise<Bug | undefined> {
    const result = await db.select().from(bugs).where(eq(bugs.id, id)).limit(1);
    return result[0];
  }

  async createBug(insertBug: InsertBug & { reporterId: string }): Promise<Bug> {
    // Get next bug number
    const lastBug = await db
      .select()
      .from(bugs)
      .orderBy(desc(bugs.bugNumber))
      .limit(1);

    const nextBugNumber = lastBug.length > 0 ? lastBug[0].bugNumber + 1 : 1000;

    // Remove bugNumber if it exists in insertBug to avoid conflicts
    const { bugNumber: _, ...bugData } = insertBug as any;

    const result = await db
      .insert(bugs)
      .values({
        ...bugData,
        bugNumber: nextBugNumber,
        status: insertBug.status || 'new',
        priority: insertBug.priority || 'medium',
        severity: insertBug.severity || 'minor',
      })
      .returning();

    const bug = result[0];

    // Create activity log
    await this.createActivityLog({
      bugId: bug.id,
      userId: insertBug.reporterId,
      action: 'created',
      field: undefined,
      oldValue: undefined,
      newValue: undefined,
    });

    return bug;
  }

  async updateBug(
    id: string,
    updateData: Partial<InsertBug>
  ): Promise<Bug | undefined> {
    const result = await db
      .update(bugs)
      .set({
        ...updateData,
        updatedAt: new Date().toISOString(),
      } as any)
      .where(eq(bugs.id, id))
      .returning();

    return result[0];
  }

  async deleteBug(id: string): Promise<boolean> {
    const result = await db.delete(bugs).where(eq(bugs.id, id)).returning();
    return result.length > 0;
  }

  // ============================================
  // COMMENT METHODS
  // ============================================

  async getCommentsByBugId(bugId: string): Promise<Comment[]> {
    const result = await db
      .select()
      .from(comments)
      .where(and(eq(comments.bugId, bugId), sql`${comments.deletedAt} IS NULL`))
      .orderBy(comments.createdAt);

    return result;
  }

  async createComment(insertComment: InsertComment): Promise<Comment> {
    const result = await db.insert(comments).values(insertComment).returning();

    const comment = result[0];

    // Create comment history entry for creation
    await this.createCommentHistory({
      commentId: comment.id,
      userId: insertComment.userId,
      action: 'created',
      contentBefore: null,
      contentAfter: comment.content,
    });

    // Create activity log
    await this.createActivityLog({
      bugId: insertComment.bugId,
      userId: insertComment.userId,
      action: 'commented',
      field: undefined,
      oldValue: undefined,
      newValue: undefined,
    });

    return comment;
  }

  async updateComment(
    id: string,
    content: string,
    userId: string
  ): Promise<Comment | undefined> {
    // Get current comment to save history
    const currentComment = await db
      .select()
      .from(comments)
      .where(eq(comments.id, id))
      .limit(1);

    if (!currentComment[0]) {
      return undefined;
    }

    const oldContent = currentComment[0].content;
    const newEditCount = (currentComment[0].editCount || 0) + 1;

    // Update comment
    const result = await db
      .update(comments)
      .set({
        content,
        updatedAt: new Date(),
        editedBy: userId,
        editCount: newEditCount,
      })
      .where(eq(comments.id, id))
      .returning();

    // Create history entry
    if (result[0]) {
      await this.createCommentHistory({
        commentId: id,
        userId,
        action: 'edited',
        contentBefore: oldContent,
        contentAfter: content,
      });

      // Create activity log for comment edit
      await this.createActivityLog({
        bugId: currentComment[0].bugId,
        userId,
        action: 'comment_edited',
        field: 'comment',
        oldValue: oldContent.substring(0, 100), // First 100 chars
        newValue: content.substring(0, 100),
      });
    }

    return result[0];
  }

  async deleteComment(id: string, userId: string): Promise<boolean> {
    // Get current comment to save history
    const currentComment = await db
      .select()
      .from(comments)
      .where(eq(comments.id, id))
      .limit(1);

    if (!currentComment[0]) {
      return false;
    }

    // Soft delete
    const result = await db
      .update(comments)
      .set({ deletedAt: new Date() })
      .where(eq(comments.id, id))
      .returning();

    // Create history entry for deletion
    if (result.length > 0) {
      await this.createCommentHistory({
        commentId: id,
        userId,
        action: 'deleted',
        contentBefore: currentComment[0].content,
        contentAfter: null,
      });

      // Create activity log for comment deletion
      await this.createActivityLog({
        bugId: currentComment[0].bugId,
        userId,
        action: 'comment_deleted',
        field: 'comment',
        oldValue: currentComment[0].content.substring(0, 100),
        newValue: null,
      });
    }

    return result.length > 0;
  }

  // ============================================
  // COMMENT HISTORY METHODS
  // ============================================

  async getCommentHistory(commentId: string): Promise<CommentHistory[]> {
    const result = await db
      .select()
      .from(commentHistory)
      .where(eq(commentHistory.commentId, commentId))
      .orderBy(commentHistory.createdAt);

    return result;
  }

  async createCommentHistory(
    insertHistory: InsertCommentHistory
  ): Promise<CommentHistory> {
    const result = await db
      .insert(commentHistory)
      .values(insertHistory)
      .returning();

    return result[0];
  }

  // ============================================
  // ACTIVITY LOG METHODS
  // ============================================

  async getActivityLogsByBugId(bugId: string): Promise<ActivityLog[]> {
    const result = await db
      .select()
      .from(activityLogs)
      .where(eq(activityLogs.bugId, bugId))
      .orderBy(activityLogs.createdAt);

    return result;
  }

  async createActivityLog(insertLog: InsertActivityLog): Promise<ActivityLog> {
    const result = await db.insert(activityLogs).values(insertLog).returning();

    return result[0];
  }

  // ============================================
  // ATTACHMENT METHODS
  // ============================================

  async getAttachmentsByBugId(bugId: string): Promise<Attachment[]> {
    const result = await db
      .select()
      .from(attachments)
      .where(eq(attachments.bugId, bugId))
      .orderBy(attachments.createdAt);

    return result;
  }

  async getAttachmentById(id: string): Promise<Attachment | undefined> {
    const result = await db
      .select()
      .from(attachments)
      .where(eq(attachments.id, id))
      .limit(1);

    return result[0];
  }

  async createAttachment(
    insertAttachment: InsertAttachment
  ): Promise<Attachment> {
    const result = await db
      .insert(attachments)
      .values(insertAttachment)
      .returning();

    return result[0];
  }

  async deleteAttachment(id: string): Promise<boolean> {
    const result = await db
      .delete(attachments)
      .where(eq(attachments.id, id))
      .returning();

    return result.length > 0;
  }

  // ============================================
  // NOTIFICATION METHODS
  // ============================================

  async createNotification(
    insertNotification: InsertNotification
  ): Promise<Notification> {
    const result = await db
      .insert(notifications)
      .values(insertNotification)
      .returning();

    return result[0];
  }

  async getNotificationsByUserId(userId: string): Promise<Notification[]> {
    const result = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, userId))
      .orderBy(desc(notifications.createdAt))
      .limit(50); // Limit to last 50 notifications

    return result;
  }

  async getNotificationById(id: string): Promise<Notification | undefined> {
    const result = await db
      .select()
      .from(notifications)
      .where(eq(notifications.id, id))
      .limit(1);

    return result[0];
  }

  async getUnreadNotificationCount(userId: string): Promise<number> {
    const result = await db
      .select()
      .from(notifications)
      .where(
        and(eq(notifications.userId, userId), eq(notifications.isRead, 0))
      );

    return result.length;
  }

  async markNotificationAsRead(id: string): Promise<void> {
    await db
      .update(notifications)
      .set({ isRead: 1 })
      .where(eq(notifications.id, id));
  }

  async markAllNotificationsAsRead(userId: string): Promise<void> {
    await db
      .update(notifications)
      .set({ isRead: 1 })
      .where(
        and(eq(notifications.userId, userId), eq(notifications.isRead, 0))
      );
  }

  // ============================================
  // STATISTICS METHODS
  // ============================================

  async getStatistics() {
    // Use SQL aggregation for better performance instead of loading all bugs
    const statusStats = await db
      .select({
        status: bugs.status,
        count: sql<number>`count(*)`.as('count'),
      })
      .from(bugs)
      .groupBy(bugs.status);

    const priorityStats = await db
      .select({
        priority: bugs.priority,
        count: sql<number>`count(*)`.as('count'),
      })
      .from(bugs)
      .groupBy(bugs.priority);

    // Convert arrays to objects for easier access
    const statusCounts: Record<string, number> = {};
    statusStats.forEach((stat) => {
      statusCounts[stat.status] = Number(stat.count);
    });

    const priorityCounts: Record<string, number> = {};
    priorityStats.forEach((stat) => {
      priorityCounts[stat.priority] = Number(stat.count);
    });

    return {
      totalBugs: Object.values(statusCounts).reduce(
        (sum, count) => sum + count,
        0
      ),
      newBugs: statusCounts.new || 0,
      inProgress: statusCounts.in_progress || 0,
      testing: statusCounts.testing || 0,
      resolved: statusCounts.resolved || 0,
      closed: statusCounts.closed || 0,
      critical: priorityCounts.critical || 0,
      high: priorityCounts.high || 0,
      medium: priorityCounts.medium || 0,
      low: priorityCounts.low || 0,
    };
  }

  // ============================================
  // SEED DEMO DATA
  // ============================================

  async seedDemoData(): Promise<void> {
    // Check if demo data already exists
    const existingUsers = await this.getAllUsers();
    if (existingUsers.length > 0) {
      return;
    }

    // Create demo users
    const demoUsers = [
      {
        username: 'admin',
        password: getSeedPassword(),
        email: 'admin@example.com',
        fullName: 'Admin User',
        role: 'admin' as const,
      },
      {
        username: 'sarah.chen',
        password: getSeedPassword(),
        email: 'sarah@example.com',
        fullName: 'Sarah Chen',
        role: 'qa' as const,
      },
      {
        username: 'mike.johnson',
        password: getSeedPassword(),
        email: 'mike@example.com',
        fullName: 'Mike Johnson',
        role: 'be' as const,
      },
      {
        username: 'emma.davis',
        password: getSeedPassword(),
        email: 'emma@example.com',
        fullName: 'Emma Davis',
        role: 'fe' as const,
      },
    ];

    const createdUsers: User[] = [];
    for (const userData of demoUsers) {
      const user = await this.createUser(userData);
      createdUsers.push(user);
    }

    // Create demo bugs
    const [admin, sarah, mike] = createdUsers;

    const demoBugs = [
      {
        title: 'Login button not responding on mobile devices',
        description:
          'When users try to tap the login button on mobile devices (iOS and Android), the button does not respond to touch events. This issue appears to be intermittent and affects approximately 30% of mobile users.',
        stepsToReproduce:
          '1. Open the application on a mobile device\n2. Navigate to the login page\n3. Fill in username and password\n4. Attempt to tap the login button\n5. Observe that button does not respond',
        expectedBehavior:
          'Button should respond to touch events and proceed with login authentication.',
        status: 'in_progress' as const,
        priority: 'critical' as const,
        severity: 'critical' as const,
        reporterId: admin.id,
        assigneeId: sarah.id,
        environment: 'production' as const,
        projectName: 'Mobile App',
        service: 'web-app' as const,
        browser: 'Mobile Safari, Chrome Mobile',
        version: 'v2.4.1',
      },
      {
        title: 'Dashboard charts showing incorrect data',
        description:
          "The analytics dashboard is displaying incorrect statistics for bug resolution rates. The pie chart shows percentages that don't add up to 100%.",
        stepsToReproduce:
          '1. Navigate to dashboard\n2. Check the resolution rate chart\n3. Compare with actual data in the database',
        expectedBehavior:
          'Charts should display accurate data that matches database records.',
        status: 'new' as const,
        priority: 'high' as const,
        severity: 'major' as const,
        reporterId: admin.id,
        environment: 'production' as const,
        projectName: 'Analytics Dashboard',
        service: 'admin-panel' as const,
        browser: 'Chrome 120',
      },
      {
        title: 'Search autocomplete not working properly',
        description:
          "The search bar's autocomplete feature is not suggesting relevant results. It shows outdated or deleted bugs.",
        stepsToReproduce:
          '1. Go to bug list page\n2. Start typing in search bar\n3. Observe autocomplete suggestions',
        status: 'testing' as const,
        priority: 'medium' as const,
        severity: 'minor' as const,
        reporterId: sarah.id,
        assigneeId: mike.id,
        environment: 'staging' as const,
        projectName: 'Bug Tracking System',
        service: 'admin-panel' as const,
      },
    ];

    for (const bugData of demoBugs) {
      const bug = await this.createBug(bugData);
    }
  }

  // ============================================
  // EMAIL PROVIDER AND TEMPLATES METHODS
  // ============================================

  async getEmailProviderSettings(): Promise<any> {
    try {
      // Try to read from file-based storage
      const fs = await import('fs/promises');
      const path = await import('path');

      const settingsPath = path.join(
        process.cwd(),
        'data',
        'email-provider-settings.json'
      );

      try {
        const data = await fs.readFile(settingsPath, 'utf-8');
        return JSON.parse(data);
      } catch (fileError) {
        // File doesn't exist, return defaults
        return {
          provider: 'smtp',
          smtp_host: '',
          smtp_port: 587,
          smtp_secure: false,
          smtp_user: '',
          smtp_pass: '',
          api_key: '',
          from_email: '',
          from_name: '',
        };
      }
    } catch (error) {
      console.error('Error reading email provider settings:', error);
      // Fallback to defaults
      return {
        provider: 'smtp',
        smtp_host: '',
        smtp_port: 587,
        smtp_secure: false,
        smtp_user: '',
        smtp_pass: '',
        api_key: '',
        from_email: '',
        from_name: '',
      };
    }
  }

  async updateEmailProviderSettings(settings: any): Promise<any> {
    try {
      // Save to file-based storage
      const fs = await import('fs/promises');
      const path = await import('path');

      const dataDir = path.join(process.cwd(), 'data');
      const settingsPath = path.join(dataDir, 'email-provider-settings.json');

      // Ensure data directory exists
      try {
        await fs.access(dataDir);
      } catch {
        await fs.mkdir(dataDir, { recursive: true });
      }

      // Save settings to file
      await fs.writeFile(
        settingsPath,
        JSON.stringify(settings, null, 2),
        'utf-8'
      );

      return settings;
    } catch (error) {
      console.error('Error saving email provider settings:', error);
      // Return settings anyway for UI feedback
      return settings;
    }
  }

  async getEmailTemplates(): Promise<any> {
    try {
      // Try to read from file-based storage
      const fs = await import('fs/promises');
      const path = await import('path');

      const templatesPath = path.join(
        process.cwd(),
        'data',
        'email-templates.json'
      );

      try {
        const data = await fs.readFile(templatesPath, 'utf-8');
        return JSON.parse(data);
      } catch (fileError) {
        // File doesn't exist, return defaults
        return {
          unified_subject: 'TrackWISE — Bug Notification: {bug_title}',
          unified_body: `
            <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; background-color: #ffffff;">
              <div style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); padding: 30px; border-radius: 12px; margin-bottom: 20px; color: white;">
                <h1 style="margin: 0; font-size: 24px; font-weight: 600; text-align: center;">TrackWISE — Bug Notification</h1>
              </div>

              <div style="background: #f8f9fa; padding: 25px; border-radius: 8px; margin-bottom: 20px; border-left: 4px solid #667eea;">
                <p style="margin: 0 0 15px 0; font-size: 16px; color: #333;"><strong>Hello {user_name},</strong></p>

                <div style="background: white; padding: 20px; border-radius: 6px; border: 1px solid #e9ecef;">
                  <p style="margin: 0 0 10px 0; font-size: 14px; color: #6c757d;"><strong>Project:</strong> {project_name} | <strong>Bug:</strong> {bug_title} (ID: {bug_id}) | <strong>Status:</strong> {bug_status}</p>

                  <p style="margin: 0 0 10px 0; font-size: 14px;"><strong>Summary:</strong> {bug_summary}</p>
                  <p style="margin: 0 0 10px 0; font-size: 14px;"><strong>Assigned to:</strong> {assigned_user}</p>
                  <p style="margin: 0 0 15px 0; font-size: 14px;"><strong>Priority:</strong> {priority} | <strong>Severity:</strong> {severity}</p>
                  <p style="margin: 0 0 15px 0; font-size: 14px;"><strong>Reported on:</strong> {report_date}</p>

                  <p style="margin: 0; font-size: 14px; color: #495057;">{notification_message}</p>
                </div>

                <div style="text-align: center; margin: 25px 0;">
                  <a href="{bug_link}" style="display: inline-block; padding: 12px 24px; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; text-decoration: none; border-radius: 6px; font-weight: 500; font-size: 16px;">View Bug Details</a>
                </div>
              </div>

              <div style="text-align: center; color: #6c757d; font-size: 12px; border-top: 1px solid #e9ecef; padding-top: 20px;">
                <p style="margin: 0 0 10px 0;">— Sent automatically by TrackWISE</p>
                <p style="margin: 0 0 10px 0;">© {current_year} TrackWISE.</p>
                <p style="margin: 0;"><a href="{app_url}" style="color: #667eea; text-decoration: none;">Manage bugs faster at {app_url}</a></p>
              </div>
            </div>
          `,
          unified_text: `
TrackWISE — Bug Notification

Project: {project_name} | Bug: {bug_title} (ID: {bug_id}) | Status: {bug_status}

Summary: {bug_summary}
Assigned to: {assigned_user}
Priority: {priority} | Severity: {severity}
Reported on: {report_date}

{notification_message}

View bug details: {bug_link}
— Sent automatically by TrackWISE

© {current_year} TrackWISE.

Manage bugs faster at {app_url}
          `,
        };
      }
    } catch (error) {
      console.error('Error reading email templates:', error);
      // Fallback to defaults
      return {
        unified_subject: 'TrackWISE — Bug Notification: {bug_title}',
        unified_body: '',
        unified_text: '',
      };
    }
  }

  async updateEmailTemplates(templates: any): Promise<any> {
    try {
      // Save to file-based storage
      const fs = await import('fs/promises');
      const path = await import('path');

      const dataDir = path.join(process.cwd(), 'data');
      const templatesPath = path.join(dataDir, 'email-templates.json');

      // Ensure data directory exists
      try {
        await fs.access(dataDir);
      } catch {
        await fs.mkdir(dataDir, { recursive: true });
      }

      // Save templates to file
      await fs.writeFile(
        templatesPath,
        JSON.stringify(templates, null, 2),
        'utf-8'
      );

      return templates;
    } catch (error) {
      console.error('Error saving email templates:', error);
      // Return templates anyway for UI feedback
      return templates;
    }
  }
}

export const dbStorage = new DatabaseStorage();

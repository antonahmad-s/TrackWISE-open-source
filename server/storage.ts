import {
  type User,
  type InsertUser,
  type Bug,
  type InsertBug,
  type Comment,
  type InsertComment,
  type ActivityLog,
  type InsertActivityLog,
  type Attachment,
  type InsertAttachment,
} from '@shared/schema';
import { randomUUID } from 'crypto';
import { getSeedPassword } from './utils/seed.utils';

// ============================================
// STORAGE INTERFACE
// ============================================

export interface IStorage {
  // User methods
  getUser(id: string): Promise<User | undefined>;
  getUserById(id: number): Promise<User | undefined>;
  getUserByEmail(email: string): Promise<User | undefined>;
  getUserByUsername(username: string): Promise<User | undefined>;
  createUser(user: InsertUser): Promise<User>;

  // Bug methods
  getAllBugs(): Promise<Bug[]>;
  getBug(id: string): Promise<Bug | undefined>;
  getBugByNumber(bugNumber: number): Promise<Bug | undefined>;
  createBug(bug: InsertBug & { reporterId: string }): Promise<Bug>;
  updateBug(id: string, bug: Partial<InsertBug>): Promise<Bug | undefined>;
  deleteBug(id: string): Promise<boolean>;

  // Comment methods
  getCommentsByBugId(bugId: string): Promise<Comment[]>;
  createComment(comment: InsertComment): Promise<Comment>;
  updateComment(
    id: string,
    content: string,
    userId: string
  ): Promise<Comment | undefined>;
  deleteComment(id: string, userId: string): Promise<boolean>;
  getCommentHistory(commentId: string): Promise<any[]>;

  // Activity log methods
  getActivityLogsByBugId(bugId: string): Promise<ActivityLog[]>;
  createActivityLog(log: InsertActivityLog): Promise<ActivityLog>;

  // Attachment methods
  getAttachmentsByBugId(bugId: string): Promise<Attachment[]>;
  createAttachment(attachment: InsertAttachment): Promise<Attachment>;
  deleteAttachment(id: string): Promise<boolean>;
}

// ============================================
// IN-MEMORY STORAGE IMPLEMENTATION
// ============================================

export class MemStorage implements IStorage {
  private users: Map<string, User>;
  private bugs: Map<string, Bug>;
  private comments: Map<string, Comment>;
  private activityLogs: Map<string, ActivityLog>;
  private attachments: Map<string, Attachment>;
  private bugCounter: number;

  constructor() {
    this.users = new Map();
    this.bugs = new Map();
    this.comments = new Map();
    this.activityLogs = new Map();
    this.attachments = new Map();
    this.bugCounter = 1000; // Start bug numbers at 1000

    // Seed with demo user
    this.seedData();
  }

  private async seedData() {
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

    for (const user of demoUsers) {
      await this.createUser(user);
    }

    // Get created users
    const admin = await this.getUserByUsername('admin');
    const sarah = await this.getUserByUsername('sarah.chen');

    if (admin && sarah) {
      // Create demo bugs
      const demoBugs = [
        {
          title: 'Login button not responding on mobile devices',
          description:
            'When users try to tap the login button on mobile devices (iOS and Android), the button does not respond to touch events.',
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
        },
        {
          title: 'Dashboard charts showing incorrect data',
          description:
            'The analytics dashboard is displaying incorrect statistics for bug resolution rates.',
          stepsToReproduce:
            '1. Navigate to dashboard\n2. Check the resolution rate chart\n3. Compare with actual data',
          status: 'new' as const,
          priority: 'high' as const,
          severity: 'major' as const,
          reporterId: admin.id,
          environment: 'production' as const,
          projectName: 'Analytics Dashboard',
          service: 'admin-panel' as const,
        },
      ];

      for (const bugData of demoBugs) {
        await this.createBug(bugData);
      }
    }
  }

  // ============================================
  // USER METHODS
  // ============================================

  async getUser(id: string): Promise<User | undefined> {
    return this.users.get(id);
  }

  async getUserById(id: number): Promise<User | undefined> {
    return Array.from(this.users.values()).find(
      (user) => user.id === id.toString()
    );
  }

  async getUserByEmail(email: string): Promise<User | undefined> {
    return Array.from(this.users.values()).find((user) => user.email === email);
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    return Array.from(this.users.values()).find(
      (user) => user.username === username
    );
  }

  async createUser(insertUser: InsertUser): Promise<User> {
    const id = randomUUID();
    const user: User = {
      ...insertUser,
      id,
      fullName: insertUser.fullName || null,
      profilePicture: null,
      telegramUsername: insertUser.telegramUsername ?? null,
      telegramUserId: insertUser.telegramUserId ?? null,
      telegramChatId: insertUser.telegramChatId ?? null,
      telegramNotificationsEnabled:
        insertUser.telegramNotificationsEnabled ?? 1,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.users.set(id, user);
    return user;
  }

  // ============================================
  // BUG METHODS
  // ============================================

  async getAllBugs(): Promise<Bug[]> {
    return Array.from(this.bugs.values()).sort((a, b) => {
      const timeA = new Date(a.createdAt).getTime();
      const timeB = new Date(b.createdAt).getTime();
      return timeB - timeA;
    });
  }

  async getBug(id: string): Promise<Bug | undefined> {
    return this.bugs.get(id);
  }

  async getBugByNumber(bugNumber: number): Promise<Bug | undefined> {
    return Array.from(this.bugs.values()).find(
      (bug) => bug.bugNumber === bugNumber
    );
  }

  async createBug(insertBug: InsertBug & { reporterId: string }): Promise<Bug> {
    const id = randomUUID();
    const bugNumber = this.bugCounter++;

    const bug: Bug = {
      id,
      bugNumber,
      title: insertBug.title,
      description: insertBug.description,
      stepsToReproduce: insertBug.stepsToReproduce || null,
      expectedBehavior: insertBug.expectedBehavior || null,
      actualBehavior: insertBug.actualBehavior || null,
      status: insertBug.status as
        | 'new'
        | 'in_progress'
        | 'testing'
        | 'resolved'
        | 'closed',
      priority: insertBug.priority as 'critical' | 'high' | 'medium' | 'low',
      severity: insertBug.severity as
        | 'critical'
        | 'major'
        | 'minor'
        | 'trivial',
      reporterId: insertBug.reporterId,
      assigneeId: insertBug.assigneeId || null,
      environment: (insertBug.environment || 'staging') as
        | 'staging'
        | 'uat'
        | 'production',
      projectName: insertBug.projectName,
      service: insertBug.service,
      browser: insertBug.browser || null,
      version: insertBug.version || null,
      tags: insertBug.tags || null,
      customFields: insertBug.customFields || null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      resolvedAt: null,
      closedAt: null,
    };

    this.bugs.set(id, bug);

    // Create activity log
    await this.createActivityLog({
      bugId: id,
      userId: insertBug.reporterId,
      action: 'created',
      field: null,
      oldValue: null,
      newValue: null,
    });

    return bug;
  }

  async updateBug(
    id: string,
    updateData: Partial<InsertBug>
  ): Promise<Bug | undefined> {
    const bug = this.bugs.get(id);
    if (!bug) return undefined;

    const updatedBug: Bug = {
      ...bug,
      ...(updateData as any),
      updatedAt: new Date().toISOString(),
    };

    this.bugs.set(id, updatedBug);
    return updatedBug;
  }

  async deleteBug(id: string): Promise<boolean> {
    return this.bugs.delete(id);
  }

  // ============================================
  // COMMENT METHODS
  // ============================================

  async getCommentsByBugId(bugId: string): Promise<Comment[]> {
    return Array.from(this.comments.values())
      .filter((comment) => comment.bugId === bugId && !comment.deletedAt)
      .sort((a, b) => {
        const timeA =
          a.createdAt instanceof Date
            ? a.createdAt.getTime()
            : new Date(a.createdAt).getTime();
        const timeB =
          b.createdAt instanceof Date
            ? b.createdAt.getTime()
            : new Date(b.createdAt).getTime();
        return timeA - timeB;
      });
  }

  async createComment(insertComment: InsertComment): Promise<Comment> {
    const id = randomUUID();
    const comment: Comment = {
      ...insertComment,
      id,
      isPinned: 0,
      editedBy: null,
      editCount: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null,
    };

    this.comments.set(id, comment);

    // Create activity log
    await this.createActivityLog({
      bugId: insertComment.bugId,
      userId: insertComment.userId,
      action: 'commented',
      field: null,
      oldValue: null,
      newValue: null,
    });

    return comment;
  }

  async updateComment(
    id: string,
    content: string,
    userId: string
  ): Promise<Comment | undefined> {
    const comment = this.comments.get(id);
    if (!comment || comment.deletedAt) return undefined;

    const updatedComment: Comment = {
      ...comment,
      content,
      updatedAt: new Date(),
      editedBy: userId,
      editCount: (comment.editCount || 0) + 1,
    };

    this.comments.set(id, updatedComment);
    return updatedComment;
  }

  async deleteComment(id: string, userId: string): Promise<boolean> {
    const comment = this.comments.get(id);
    if (!comment) return false;

    // Soft delete
    const deletedComment: Comment = {
      ...comment,
      deletedAt: new Date(),
    };

    this.comments.set(id, deletedComment);
    return true;
  }

  async getCommentHistory(commentId: string): Promise<any[]> {
    // In-memory storage doesn't support history
    return [];
  }

  // ============================================
  // ACTIVITY LOG METHODS
  // ============================================

  async getActivityLogsByBugId(bugId: string): Promise<ActivityLog[]> {
    return Array.from(this.activityLogs.values())
      .filter((log) => log.bugId === bugId)
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  }

  async createActivityLog(insertLog: InsertActivityLog): Promise<ActivityLog> {
    const id = randomUUID();
    const log: ActivityLog = {
      ...insertLog,
      id,
      field: insertLog.field || null,
      oldValue: insertLog.oldValue || null,
      newValue: insertLog.newValue || null,
      createdAt: new Date(),
    };

    this.activityLogs.set(id, log);
    return log;
  }

  // ============================================
  // ATTACHMENT METHODS
  // ============================================

  async getAttachmentsByBugId(bugId: string): Promise<Attachment[]> {
    return Array.from(this.attachments.values())
      .filter((attachment) => attachment.bugId === bugId)
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  }

  async createAttachment(
    insertAttachment: InsertAttachment
  ): Promise<Attachment> {
    const id = randomUUID();
    const attachment: Attachment = {
      ...insertAttachment,
      id,
      createdAt: new Date(),
    };

    this.attachments.set(id, attachment);
    return attachment;
  }

  async deleteAttachment(id: string): Promise<boolean> {
    return this.attachments.delete(id);
  }
}

export const storage = new MemStorage();

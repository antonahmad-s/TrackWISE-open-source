/**
 * 🔔 Notification Service Layer
 *
 * Centralized service for managing all notification operations including:
 * - Creating notifications in database
 * - Sending email notifications
 * - Sending Telegram notifications
 * - Retry logic and error handling
 * - Dead letter queue for failed notifications
 *
 * @module NotificationService
 */

import { dbStorage } from '../storage-db';
import { telegramService } from './telegram.service';
import { sendEmailWithRetry } from '../email';
import { logger } from '../lib/logger';
import type { InsertNotification, Notification } from '@shared/schema';

/**
 * Notification with delivery options
 */
export interface NotificationOptions {
  notificationData: InsertNotification;
  bugNumber?: number;
  sendEmail?: boolean;
  sendTelegram?: boolean;
  maxRetries?: number;
}

/**
 * Notification delivery result
 */
export interface NotificationResult {
  notification: Notification;
  emailSent: boolean;
  telegramSent: boolean;
  errors: Array<{
    channel: 'email' | 'telegram';
    error: string;
  }>;
}

/**
 * Failed notification entry for dead letter queue
 */
interface FailedNotification {
  notificationId: string;
  userId: string;
  channel: 'email' | 'telegram';
  reason: string;
  attemptCount: number;
  lastAttempt: Date;
  data: any;
}

/**
 * In-memory dead letter queue for failed notifications
 * TODO: Move to Redis or database for persistence
 */
const deadLetterQueue: FailedNotification[] = [];

/**
 * 🔔 Notification Service Class
 *
 * Handles all notification operations with proper error handling,
 * retry logic, and dead letter queue management.
 */
export class NotificationService {
  private maxRetries: number;
  private retryDelay: number;

  constructor(maxRetries = 3, retryDelay = 2000) {
    this.maxRetries = maxRetries;
    this.retryDelay = retryDelay;
  }

  /**
   * Create notification and send via all enabled channels
   *
   * @param options - Notification options including data and delivery preferences
   * @returns Result containing notification and delivery status
   */
  async createAndSendNotification(
    options: NotificationOptions
  ): Promise<NotificationResult> {
    const {
      notificationData,
      bugNumber,
      sendEmail = true,
      sendTelegram = true,
      maxRetries = this.maxRetries,
    } = options;

    const result: NotificationResult = {
      notification: null as any,
      emailSent: false,
      telegramSent: false,
      errors: [],
    };

    try {
      // Step 1: Create notification in database
      result.notification = await dbStorage.createNotification(
        notificationData
      );

      logger.info('Notification created in database', {
        notificationId: result.notification.id,
        userId: notificationData.userId,
        type: notificationData.type,
      });

      // Step 2: Get recipient information
      const recipient = await dbStorage.getUser(notificationData.userId);
      if (!recipient) {
        throw new Error(`User not found: ${notificationData.userId}`);
      }

      // Step 3: Fetch bug data if needed
      let bugData = null;
      if (notificationData.bugId) {
        bugData = await this.fetchBugData(notificationData.bugId);
      }

      // Step 4: Send email notification
      if (sendEmail && recipient.email) {
        try {
          result.emailSent = await this.sendEmailNotification(
            recipient,
            result.notification,
            bugNumber,
            bugData,
            maxRetries
          );
        } catch (error) {
          const errorMsg =
            error instanceof Error ? error.message : 'Unknown error';
          logger.error('Email notification failed', {
            notificationId: result.notification.id,
            error: errorMsg,
          });
          result.errors.push({ channel: 'email', error: errorMsg });

          // Add to dead letter queue
          this.addToDeadLetterQueue({
            notificationId: result.notification.id,
            userId: recipient.id,
            channel: 'email',
            reason: errorMsg,
            attemptCount: maxRetries,
            lastAttempt: new Date(),
            data: { recipient, notification: result.notification, bugData },
          });
        }
      }

      // Step 5: Send Telegram notification
      if (
        sendTelegram &&
        recipient.telegramChatId &&
        recipient.telegramNotificationsEnabled
      ) {
        try {
          result.telegramSent = await this.sendTelegramNotification(
            recipient,
            result.notification,
            bugNumber,
            bugData
          );
        } catch (error) {
          const errorMsg =
            error instanceof Error ? error.message : 'Unknown error';
          logger.error('Telegram notification failed', {
            notificationId: result.notification.id,
            error: errorMsg,
          });
          result.errors.push({ channel: 'telegram', error: errorMsg });

          // Add to dead letter queue
          this.addToDeadLetterQueue({
            notificationId: result.notification.id,
            userId: recipient.id,
            channel: 'telegram',
            reason: errorMsg,
            attemptCount: 1,
            lastAttempt: new Date(),
            data: { recipient, notification: result.notification, bugData },
          });
        }
      }

      logger.info('Notification processing completed', {
        notificationId: result.notification.id,
        emailSent: result.emailSent,
        telegramSent: result.telegramSent,
        hasErrors: result.errors.length > 0,
      });

      return result;
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to create notification', {
        userId: notificationData.userId,
        type: notificationData.type,
        error: errorMsg,
      });
      throw error;
    }
  }

  /**
   * Fetch bug data with related information
   *
   * @param bugId - Bug ID to fetch
   * @returns Bug data with assignee and reporter info
   */
  private async fetchBugData(bugId: string): Promise<any> {
    try {
      const bug = await dbStorage.getBug(bugId);
      if (!bug) {
        return null;
      }

      // Get assignee and reporter names
      const assignee = bug.assigneeId
        ? await dbStorage.getUser(bug.assigneeId)
        : null;
      const reporter = bug.reporterId
        ? await dbStorage.getUser(bug.reporterId)
        : null;

      return {
        id: bug.id,
        bugNumber: bug.bugNumber,
        title: bug.title,
        description: bug.description,
        status: bug.status,
        priority: bug.priority,
        severity: bug.severity,
        environment: bug.environment,
        project_name: bug.projectName,
        service: bug.service,
        assigned_to: assignee
          ? assignee.fullName || assignee.username
          : 'Unassigned',
        reporter: reporter ? reporter.fullName || reporter.username : 'Unknown',
        created_at: bug.createdAt,
        updated_at: bug.updatedAt,
      };
    } catch (error) {
      logger.warn('Could not fetch bug data for notification', {
        bugId,
        error: error instanceof Error ? error.message : String(error),
      });
      return null;
    }
  }

  /**
   * Send email notification with retry logic
   *
   * @param recipient - User to send notification to
   * @param notification - Notification data
   * @param bugNumber - Bug number for email
   * @param bugData - Bug data for email template
   * @param maxRetries - Maximum retry attempts
   * @returns True if email sent successfully
   */
  private async sendEmailNotification(
    recipient: any,
    notification: Notification,
    bugNumber?: number,
    bugData?: any,
    maxRetries: number = 3
  ): Promise<boolean> {
    const success = await sendEmailWithRetry(
      recipient.email,
      recipient.fullName || recipient.username,
      notification,
      bugNumber,
      bugData,
      maxRetries
    );

    if (!success) {
      throw new Error('Email sending failed after all retries');
    }

    return true;
  }

  /**
   * Send Telegram notification
   *
   * @param recipient - User to send notification to
   * @param notification - Notification data
   * @param bugNumber - Bug number
   * @param bugData - Bug data for template
   * @returns True if Telegram message sent successfully
   */
  private async sendTelegramNotification(
    recipient: any,
    notification: Notification,
    bugNumber?: number,
    bugData?: any
  ): Promise<boolean> {
    await telegramService.sendBugNotification(
      recipient.telegramChatId,
      notification,
      bugNumber,
      bugData
    );

    return true;
  }

  /**
   * Add failed notification to dead letter queue
   *
   * @param failedNotification - Failed notification data
   */
  private addToDeadLetterQueue(failedNotification: FailedNotification): void {
    deadLetterQueue.push(failedNotification);

    // Limit queue size (keep last 1000 failures)
    if (deadLetterQueue.length > 1000) {
      deadLetterQueue.shift();
    }

    logger.warn('Notification added to dead letter queue', {
      notificationId: failedNotification.notificationId,
      channel: failedNotification.channel,
      queueSize: deadLetterQueue.length,
    });
  }

  /**
   * Get dead letter queue statistics
   *
   * @returns Queue statistics
   */
  getDeadLetterQueueStats(): {
    total: number;
    byChannel: Record<string, number>;
    byUser: Record<string, number>;
    oldest?: Date;
    newest?: Date;
  } {
    const stats = {
      total: deadLetterQueue.length,
      byChannel: {} as Record<string, number>,
      byUser: {} as Record<string, number>,
      oldest: deadLetterQueue[0]?.lastAttempt,
      newest: deadLetterQueue[deadLetterQueue.length - 1]?.lastAttempt,
    };

    for (const item of deadLetterQueue) {
      stats.byChannel[item.channel] = (stats.byChannel[item.channel] || 0) + 1;
      stats.byUser[item.userId] = (stats.byUser[item.userId] || 0) + 1;
    }

    return stats;
  }

  /**
   * Retry failed notifications from dead letter queue
   *
   * @param limit - Maximum number of items to retry
   * @returns Number of successfully retried notifications
   */
  async retryDeadLetterQueue(limit: number = 10): Promise<number> {
    let successCount = 0;
    const itemsToRetry = deadLetterQueue.splice(0, limit);

    for (const item of itemsToRetry) {
      try {
        if (item.channel === 'email') {
          const { recipient, notification, bugData } = item.data;
          await this.sendEmailNotification(
            recipient,
            notification,
            undefined,
            bugData
          );
          successCount++;
        } else if (item.channel === 'telegram') {
          const { recipient, notification, bugData } = item.data;
          await this.sendTelegramNotification(
            recipient,
            notification,
            undefined,
            bugData
          );
          successCount++;
        }

        logger.info('Successfully retried notification from DLQ', {
          notificationId: item.notificationId,
          channel: item.channel,
        });
      } catch (error) {
        logger.error('Failed to retry notification from DLQ', {
          notificationId: item.notificationId,
          channel: item.channel,
          error: error instanceof Error ? error.message : String(error),
        });
        // Add back to queue if retry fails
        this.addToDeadLetterQueue({
          ...item,
          attemptCount: item.attemptCount + 1,
          lastAttempt: new Date(),
        });
      }
    }

    logger.info('DLQ retry completed', {
      attempted: itemsToRetry.length,
      succeeded: successCount,
      failed: itemsToRetry.length - successCount,
    });

    return successCount;
  }
}

// Export singleton instance
export const notificationService = new NotificationService();

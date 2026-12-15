import { db } from './db.ts';
import { emailLogs } from '../shared/schema.ts';
import { eq, and, desc } from 'drizzle-orm';

// Email delivery status types
export type EmailStatus =
  | 'sent'
  | 'delivered'
  | 'bounced'
  | 'complained'
  | 'failed';

// Email analytics interface
export interface EmailAnalytics {
  totalSent: number;
  totalDelivered: number;
  totalBounced: number;
  totalComplained: number;
  totalFailed: number;
  deliveryRate: number;
  bounceRate: number;
  complaintRate: number;
  recentLogs: EmailLog[];
}

// Email log interface
export interface EmailLog {
  id?: number;
  recipientEmail: string;
  recipientName: string;
  subject: string;
  notificationType: string;
  status: EmailStatus;
  messageId?: string | null;
  errorMessage?: string | null;
  sentAt: Date;
  deliveredAt?: Date | null;
  createdAt?: Date;
}

// Log email sending attempt
export async function logEmailAttempt(
  logData: Omit<EmailLog, 'id' | 'createdAt'>
): Promise<void> {
  try {
    await db.insert(emailLogs).values({
      ...logData,
      createdAt: new Date(),
    });
  } catch (error) {
    console.warn(
      '⚠️ Email logging failed (table may not exist):',
      error.message
    );
    // Don't throw - logging failure shouldn't break email sending
  }
}

// Update email delivery status
export async function updateEmailStatus(
  messageId: string,
  status: EmailStatus,
  deliveredAt?: Date
): Promise<void> {
  try {
    const updateData: any = { status };
    if (deliveredAt) {
      updateData.deliveredAt = deliveredAt;
    }

    await db
      .update(emailLogs)
      .set(updateData)
      .where(eq(emailLogs.messageId, messageId));
  } catch (error) {
    console.error('Failed to update email status:', error);
  }
}

// Get email analytics
export async function getEmailAnalytics(
  days: number = 30
): Promise<EmailAnalytics> {
  try {
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);

    const logs = await db
      .select()
      .from(emailLogs)
      .where(eq(emailLogs.createdAt, startDate))
      .orderBy(desc(emailLogs.createdAt))
      .limit(100);

    const totalSent = logs.length;
    const totalDelivered = logs.filter(
      (log) => log.status === 'delivered'
    ).length;
    const totalBounced = logs.filter((log) => log.status === 'bounced').length;
    const totalComplained = logs.filter(
      (log) => log.status === 'complained'
    ).length;
    const totalFailed = logs.filter((log) => log.status === 'failed').length;

    return {
      totalSent,
      totalDelivered,
      totalBounced,
      totalComplained,
      totalFailed,
      deliveryRate: totalSent > 0 ? (totalDelivered / totalSent) * 100 : 0,
      bounceRate: totalSent > 0 ? (totalBounced / totalSent) * 100 : 0,
      complaintRate: totalSent > 0 ? (totalComplained / totalSent) * 100 : 0,
      recentLogs: logs.slice(0, 10),
    };
  } catch (error) {
    console.error('Failed to get email analytics:', error);
    return {
      totalSent: 0,
      totalDelivered: 0,
      totalBounced: 0,
      totalComplained: 0,
      totalFailed: 0,
      deliveryRate: 0,
      bounceRate: 0,
      complaintRate: 0,
      recentLogs: [],
    };
  }
}

// Check if email is bouncing (too many bounces in last 24 hours)
export async function isEmailBouncing(email: string): Promise<boolean> {
  try {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);

    const bounceCount = await db
      .select()
      .from(emailLogs)
      .where(
        and(
          eq(emailLogs.recipientEmail, email),
          eq(emailLogs.status, 'bounced'),
          eq(emailLogs.createdAt, yesterday)
        )
      );

    // Consider bouncing if more than 3 bounces in 24 hours
    return bounceCount.length > 3;
  } catch (error) {
    console.warn(
      '⚠️ Email bounce check failed (table may not exist):',
      error.message
    );
    return false;
  }
}

// Clean up old email logs (keep last 90 days)
export async function cleanupOldEmailLogs(): Promise<void> {
  try {
    const ninetyDaysAgo = new Date();
    ninetyDaysAgo.setDate(ninetyDaysAgo.getDate() - 90);

    await db.delete(emailLogs).where(eq(emailLogs.createdAt, ninetyDaysAgo));

    // Cleaned up old email logs
  } catch (error) {
    console.error('Failed to cleanup old email logs:', error);
  }
}

// Handle bounce notification (webhook callback)
export async function handleBounceNotification(
  email: string,
  bounceType: 'hard' | 'soft',
  bounceMessage?: string
): Promise<void> {
  try {
    // Log the bounce
    await logEmailAttempt({
      recipientEmail: email,
      recipientName: 'Unknown',
      subject: 'Bounce Notification',
      notificationType: 'bounce',
      status: 'bounced',
      errorMessage: `${bounceType} bounce: ${
        bounceMessage || 'Unknown reason'
      }`,
      sentAt: new Date(),
    });

    // For hard bounces, we might want to mark the email as undeliverable
    if (bounceType === 'hard') {
      // Hard bounce detected
      // In a real implementation, you might want to add this email to a suppression list
    }
  } catch (error) {
    console.error('Failed to handle bounce notification:', error);
  }
}

// Handle complaint notification (marked as spam)
export async function handleComplaintNotification(
  email: string,
  complaintType: string
): Promise<void> {
  try {
    await logEmailAttempt({
      recipientEmail: email,
      recipientName: 'Unknown',
      subject: 'Spam Complaint',
      notificationType: 'complaint',
      status: 'complained',
      errorMessage: `Marked as spam: ${complaintType}`,
      sentAt: new Date(),
    });

    // Spam complaint received
    // In a real implementation, immediately stop sending emails to this address
  } catch (error) {
    console.error('Failed to handle complaint notification:', error);
  }
}

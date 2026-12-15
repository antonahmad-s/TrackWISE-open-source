// Email Analytics API Endpoints
// This file contains email analytics endpoints that should be integrated into the main worker.ts

import { Hono } from 'hono';
import { authGuard } from './auth.js';
import { supabase } from './supabase.js';

// Create email analytics router
const emailAnalyticsRouter = new Hono();

// Get email analytics dashboard data
emailAnalyticsRouter.get('/api/email/analytics', authGuard, async (c) => {
  try {
    const user = c.get('user');

    // Only allow superadmin and admin to view email analytics
    if (user.role !== 'superadmin' && user.role !== 'admin') {
      return c.json(
        {
          success: false,
          message: 'Unauthorized: Insufficient permissions',
        },
        403
      );
    }

    const sb = supabase(c.env);

    // Get analytics data from email_logs table
    const { data: emailLogs, error } = await sb
      .from('email_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(1000); // Get last 1000 emails for analysis

    if (error) {
      console.error('Email analytics fetch error:', error);
      return c.json(
        {
          success: false,
          message: 'Failed to fetch email analytics data',
          error: error.message,
        },
        500
      );
    }

    // Calculate analytics
    const totalEmails = emailLogs?.length || 0;
    const deliveredEmails =
      emailLogs?.filter((log) => log.status === 'delivered').length || 0;
    const bouncedEmails =
      emailLogs?.filter((log) => log.status === 'bounced').length || 0;
    const failedEmails =
      emailLogs?.filter((log) => log.status === 'failed').length || 0;

    // Calculate delivery rate
    const deliveryRate =
      totalEmails > 0 ? (deliveredEmails / totalEmails) * 100 : 0;

    // Get recent emails (last 24 hours)
    const oneDayAgo = new Date();
    oneDayAgo.setDate(oneDayAgo.getDate() - 1);

    const recentEmails =
      emailLogs?.filter((log) => new Date(log.created_at) > oneDayAgo) || [];

    const recentDelivered = recentEmails.filter(
      (log) => log.status === 'delivered'
    ).length;
    const recentBounced = recentEmails.filter(
      (log) => log.status === 'bounced'
    ).length;
    const recentFailed = recentEmails.filter(
      (log) => log.status === 'failed'
    ).length;

    // Group by email type
    const emailTypeStats = {};
    emailLogs?.forEach((log) => {
      const type = log.email_type || 'unknown';
      if (!emailTypeStats[type]) {
        emailTypeStats[type] = {
          total: 0,
          delivered: 0,
          bounced: 0,
          failed: 0,
        };
      }
      emailTypeStats[type].total++;
      if (log.status === 'delivered') emailTypeStats[type].delivered++;
      if (log.status === 'bounced') emailTypeStats[type].bounced++;
      if (log.status === 'failed') emailTypeStats[type].failed++;
    });

    // Get bounce reasons if any
    const bounceReasons = {};
    emailLogs
      ?.filter((log) => log.status === 'bounced' && log.bounce_reason)
      .forEach((log) => {
        const reason = log.bounce_reason;
        bounceReasons[reason] = (bounceReasons[reason] || 0) + 1;
      });

    return c.json({
      success: true,
      data: {
        overview: {
          totalEmails,
          deliveredEmails,
          bouncedEmails,
          failedEmails,
          deliveryRate: Math.round(deliveryRate * 100) / 100, // Round to 2 decimal places
        },
        recent: {
          total: recentEmails.length,
          delivered: recentDelivered,
          bounced: recentBounced,
          failed: recentFailed,
          period: '24 hours',
        },
        byType: emailTypeStats,
        bounceReasons,
        recentLogs: emailLogs?.slice(0, 50) || [], // Return last 50 logs
      },
      timestamp: new Date().toISOString(),
    });
  } catch (error: any) {
    console.error('Email analytics endpoint error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to get email analytics',
        error: error.message,
      },
      500
    );
  }
});

// Get email delivery statistics by date range
emailAnalyticsRouter.get(
  '/api/email/analytics/delivery',
  authGuard,
  async (c) => {
    try {
      const user = c.get('user');

      // Only allow superadmin and admin to view email analytics
      if (user.role !== 'superadmin' && user.role !== 'admin') {
        return c.json(
          {
            success: false,
            message: 'Unauthorized: Insufficient permissions',
          },
          403
        );
      }

      const sb = supabase(c.env);

      // Parse query parameters
      const days = parseInt(c.req.query('days') || '30');
      const startDate = new Date();
      startDate.setDate(startDate.getDate() - days);

      const { data: emailLogs, error } = await sb
        .from('email_logs')
        .select('created_at, status, email_type')
        .gte('created_at', startDate.toISOString())
        .order('created_at', { ascending: true });

      if (error) {
        console.error('Email delivery stats fetch error:', error);
        return c.json(
          {
            success: false,
            message: 'Failed to fetch email delivery statistics',
            error: error.message,
          },
          500
        );
      }

      // Group by date
      const dailyStats = {};
      emailLogs?.forEach((log) => {
        const date = new Date(log.created_at).toISOString().split('T')[0]; // YYYY-MM-DD format

        if (!dailyStats[date]) {
          dailyStats[date] = {
            date,
            total: 0,
            delivered: 0,
            bounced: 0,
            failed: 0,
            pending: 0,
          };
        }

        dailyStats[date].total++;
        switch (log.status) {
          case 'delivered':
            dailyStats[date].delivered++;
            break;
          case 'bounced':
            dailyStats[date].bounced++;
            break;
          case 'failed':
            dailyStats[date].failed++;
            break;
          case 'pending':
            dailyStats[date].pending++;
            break;
        }
      });

      // Convert to array and sort by date
      const statsArray = Object.values(dailyStats).sort((a: any, b: any) =>
        a.date.localeCompare(b.date)
      );

      return c.json({
        success: true,
        data: {
          period: `${days} days`,
          dailyStats: statsArray,
          summary: {
            totalEmails: emailLogs?.length || 0,
            averageDaily: Math.round((emailLogs?.length || 0) / days),
            dateRange: {
              start: startDate.toISOString().split('T')[0],
              end: new Date().toISOString().split('T')[0],
            },
          },
        },
        timestamp: new Date().toISOString(),
      });
    } catch (error: any) {
      console.error('Email delivery stats endpoint error:', error);
      return c.json(
        {
          success: false,
          message: 'Failed to get email delivery statistics',
          error: error.message,
        },
        500
      );
    }
  }
);

// Handle email bounce webhook (for external email providers)
emailAnalyticsRouter.post('/api/email/webhook/bounce', async (c) => {
  try {
    const body = await c.req.json();
    const sb = supabase(c.env);

    // This endpoint should be called by email providers when emails bounce
    // Expected body format may vary by provider (SendGrid, Mailgun, etc.)

    // Bounce webhook received

    // Extract bounce information (this will vary by email provider)
    const bouncedEmails = body.bouncedEmails || [];
    const bounceReason = body.reason || body.bounce_reason || 'unknown';

    // Update email logs for bounced emails
    for (const emailData of bouncedEmails) {
      const { email, messageId } = emailData;

      // Find the email log entry
      const { data: emailLog, error: findError } = await sb
        .from('email_logs')
        .select('id')
        .eq('recipient_email', email)
        .eq('message_id', messageId)
        .eq('status', 'pending')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!findError && emailLog) {
        // Update the status to bounced
        await sb
          .from('email_logs')
          .update({
            status: 'bounced',
            bounce_reason: bounceReason,
            updated_at: new Date().toISOString(),
          })
          .eq('id', emailLog.id);

        // Email bounced
      }
    }

    return c.json({
      success: true,
      message: 'Bounce notification processed',
      processed: bouncedEmails.length,
    });
  } catch (error: any) {
    console.error('Bounce webhook error:', error);
    return c.json(
      {
        success: false,
        message: 'Failed to process bounce notification',
        error: error.message,
      },
      500
    );
  }
});

export { emailAnalyticsRouter };

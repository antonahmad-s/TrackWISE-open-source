// server/utils/email.utils.ts - Email sending utilities
/**
 * Map bug data to MailerSend template variables
 */
export function mapBugToTemplateVariables(
  bug: any,
  user: any,
  additionalData?: {
    assignedUser?: string;
    commentText?: string;
    oldStatus?: string;
    newStatus?: string;
    message?: string;
  }
): Array<{ var: string; value: string }> {
  return [
    { var: 'user_name', value: user?.username || user?.email || 'User' },
    { var: 'bug_title', value: bug?.title || 'Untitled Bug' },
    { var: 'bug_id', value: String(bug?.id || 'N/A') },
    {
      var: 'bug_status',
      value: additionalData?.newStatus || bug?.status || 'Unknown',
    },
    {
      var: 'bug_summary',
      value: bug?.description || bug?.summary || 'No description provided',
    },
    {
      var: 'assigned_user',
      value: additionalData?.assignedUser || 'Unassigned',
    },
    { var: 'priority', value: bug?.priority || 'Medium' },
    { var: 'severity', value: bug?.severity || 'Medium' },
    { var: 'project_name', value: bug?.project_name || 'General' },
    {
      var: 'report_date',
      value: bug?.created_at
        ? new Date(bug.created_at).toLocaleDateString()
        : new Date().toLocaleDateString(),
    },
    { var: 'bug_link', value: `${(typeof process !== 'undefined' && process.env?.APP_URL) || 'http://localhost:5173'}/bugs/${bug?.id || ''}` },
    {
      var: 'notification_message',
      value: additionalData?.message || `Bug #${bug?.id} has been updated`,
    },
    { var: 'comment_text', value: additionalData?.commentText || '' },
    { var: 'old_status', value: additionalData?.oldStatus || '' },
    {
      var: 'new_status',
      value: additionalData?.newStatus || bug?.status || '',
    },
  ];
}

/**
 * Send email via MailerSend API with template support
 */
export async function sendMailerSendEmail(
  emailSettings: any,
  recipient: { email: string; name: string },
  options: {
    templateId?: string;
    templateVariables?: Array<{ var: string; value: string }>;
    subject?: string;
    html?: string;
    text?: string;
  }
): Promise<{ success: boolean; error?: string; messageId?: string }> {
  try {
    if (!emailSettings?.api_key || !emailSettings?.mailersend_base_url) {
      return { success: false, error: 'MailerSend not configured' };
    }

    const useTemplate = !!options.templateId;

    let emailBody: any = {
      from: {
        email:
          emailSettings.mailersend_from_email ||
          emailSettings.from_email ||
          'noreply@example.com',
        name:
          emailSettings.mailersend_from_name ||
          emailSettings.from_name ||
          'TrackWise',
      },
      to: [
        {
          email: recipient.email,
          name: recipient.name,
        },
      ],
    };

    if (useTemplate) {
      // Use MailerSend template with variables
      emailBody.template_id = options.templateId;
      emailBody.variables = [
        {
          email: recipient.email,
          substitutions: options.templateVariables || [],
        },
      ];
    } else {
      // Use HTML/text email (legacy method)
      emailBody.subject = options.subject;
      emailBody.html = options.html;
      emailBody.text = options.text;
    }

    const response = await fetch(`${emailSettings.mailersend_base_url}/email`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${emailSettings.api_key}`,
      },
      body: JSON.stringify(emailBody),
    });

    if (response.ok) {
      // MailerSend returns 202 Accepted with empty body on success
      let responseData: any = {};
      const contentType = response.headers.get('content-type');

      if (contentType && contentType.includes('application/json')) {
        try {
          responseData = await response.json();
        } catch (jsonError) {
          // Response has no JSON body (likely 202 Accepted with empty body)
        }
      }

      return {
        success: true,
        messageId:
          responseData?.message_id ||
          response.headers.get('x-message-id') ||
          null,
      };
    } else {
      let errorDetails = '';
      try {
        const errorData = await response.json();
        console.error('❌ MailerSend API error:', errorData);
        errorDetails = errorData.message || JSON.stringify(errorData);
      } catch (e) {
        errorDetails = await response.text();
      }

      return {
        success: false,
        error: `MailerSend API error (${response.status}): ${errorDetails}`,
      };
    }
  } catch (error: any) {
    console.error('Email sending failed:', error);
    return {
      success: false,
      error: error.message,
    };
  }
}

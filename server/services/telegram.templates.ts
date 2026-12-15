export type MarkdownParseMode = 'Markdown';

export interface InlineKeyboardButton {
  text: string;
  url?: string;
  callback_data?: string;
}

export interface InlineKeyboardMarkup {
  inline_keyboard: InlineKeyboardButton[][];
}

export interface TelegramTemplateResult {
  text: string;
  parse_mode: MarkdownParseMode;
  reply_markup?: InlineKeyboardMarkup;
  disable_web_page_preview?: boolean;
}

export interface TelegramBug {
  id: number | string;
  title: string;
  status?: string;
  old_status?: string;
  severity?: string;
  priority?: string;
  module?: string;
  project_name?: string;
  summary?: string;
  reporter?: { name?: string };
  assignee?: {
    name?: string;
    userId?: string;
    telegram_chat_id?: string | number;
  };
  url?: string;
}

export interface TelegramActors {
  assigned_user?: string;
  reporter?: string;
  comment_author?: string;
  updated_by?: string;
}

export interface TelegramEventExtras {
  comment_excerpt?: string;
  change_summary?: string;
  notification_message?: string;
}

export type TelegramEventType =
  | 'bug_assigned'
  | 'bug_status_changed'
  | 'bug_commented'
  | 'bug_created'
  | 'bug_updated';

const MD_SPECIAL_CHARS = /[_*[\]()~`>#+\-=|{}.!]/g;

export function escapeMarkdown(
  value: string | number | null | undefined
): string {
  if (value === null || value === undefined) return '\\-';
  return String(value).replace(MD_SPECIAL_CHARS, '\\$&');
}

// 🎨 ENHANCEMENT: Visual badges for better UX
export function getStatusBadge(status: string | null | undefined): string {
  if (!status) return '⚪ Unknown';

  const badges: Record<string, string> = {
    Open: '🔴 Open',
    'In Progress': '🟡 In Progress',
    'In Review': '🟣 In Review',
    Resolved: '🟢 Resolved',
    Closed: '⚫ Closed',
    'On Hold': '🔵 On Hold',
    Pending: '🟠 Pending',
    Reopened: '🔴 Reopened',
  };

  return badges[status] || `⚪ ${status}`;
}

export function getSeverityBadge(severity: string | null | undefined): string {
  if (!severity) return '';

  const badges: Record<string, string> = {
    Critical: '🔥 Critical',
    Major: '⚠️ Major',
    Minor: 'ℹ️ Minor',
    Low: '💤 Low',
    Blocker: '🚨 Blocker',
  };

  return badges[severity] || severity;
}

export function getPriorityBadge(priority: string | null | undefined): string {
  if (!priority) return '';

  const badges: Record<string, string> = {
    Urgent: '🚨 Urgent',
    High: '🔺 High',
    Medium: '🔶 Medium',
    Low: '🔻 Low',
  };

  return badges[priority] || priority;
}

export function mentionByChatId(
  chatId: string | number,
  fallback = 'User'
): string {
  return `[${escapeMarkdown(fallback)}](tg://user?id=${chatId})`;
}

export function renderBugCard(
  bug: TelegramBug,
  ctx?: { mentionAssignee?: (fallback?: string) => string | null }
): string {
  const lines: string[] = [];
  lines.push(`*#${escapeMarkdown(bug.id)}* — *${escapeMarkdown(bug.title)}*`);

  // 🎨 ENHANCEMENT: Use visual badges
  const status = bug.status ? getStatusBadge(bug.status) : '\\-';
  const severity = bug.severity ? getSeverityBadge(bug.severity) : '\\-';
  const module = bug.module ? escapeMarkdown(bug.module) : '\\-';

  lines.push(`*Status:* ${status}`);
  lines.push(`*Severity:* ${severity}  •  *Module:* ${module}`);
  lines.push(`*Reporter:* ${escapeMarkdown(bug.reporter?.name || '-')}`);

  let assigneeStr = '\\-';
  if (bug.assignee?.telegram_chat_id) {
    assigneeStr = mentionByChatId(
      bug.assignee.telegram_chat_id,
      bug.assignee.name || 'Assignee'
    );
  } else if (bug.assignee?.name) {
    const fallbackMention = ctx?.mentionAssignee?.(bug.assignee.name);
    assigneeStr = fallbackMention || escapeMarkdown(bug.assignee.name);
  }
  lines.push(`*Assignee:* ${assigneeStr}`);

  if (bug.summary) {
    lines.push('');
    lines.push(`_${escapeMarkdown(bug.summary)}_`);
  }

  if (bug.url) {
    lines.push('');
    lines.push(`[Open in TrackWise](${bug.url})`);
  }

  return lines.join('\n');
}

export function bugActionsKeyboard(bug: TelegramBug): InlineKeyboardMarkup {
  const bugUrl =
    bug.url ||
    `${(typeof process !== 'undefined' && process.env?.APP_URL) || 'http://localhost:5173'}/bug/${encodeURIComponent(String(bug.id))}`;
  return {
    inline_keyboard: [
      [{ text: '🔗 Open', url: bugUrl }],
      [
        { text: '👤 Assign to me', callback_data: `bug:assign:${bug.id}` },
        { text: '✅ Close', callback_data: `bug:close:${bug.id}` },
      ],
    ],
  };
}

export function myBugItemKeyboard(
  bugId: number | string
): InlineKeyboardMarkup {
  return {
    inline_keyboard: [[{ text: '👁 View', callback_data: `bug:view:${bugId}` }]],
  };
}

export function myBugsPaginationKeyboard(
  page: number,
  totalPages: number
): InlineKeyboardMarkup {
  const hasPrev = page > 1;
  const hasNext = page < totalPages;
  const row: InlineKeyboardButton[] = [];
  if (hasPrev)
    row.push({ text: '⬅️ Prev', callback_data: `mybugs:page:${page - 1}` });
  row.push({ text: '🔄 Refresh', callback_data: `mybugs:page:${page}` });
  if (hasNext)
    row.push({ text: 'Next ➡️', callback_data: `mybugs:page:${page + 1}` });
  return { inline_keyboard: [row] };
}

export function formatMyBugListItem(bug: TelegramBug): string {
  // 🎨 ENHANCEMENT: Use visual badges for better readability
  const status = bug.status ? getStatusBadge(bug.status) : '\\-';
  const severity = bug.severity ? getSeverityBadge(bug.severity) : '\\-';

  return `#${escapeMarkdown(bug.id)} — *${escapeMarkdown(
    bug.title
  )}*\n${status} • ${severity}`;
}

export function buildBugNotificationTemplate(
  event: TelegramEventType,
  bug: TelegramBug,
  actors: TelegramActors = {},
  extras: TelegramEventExtras = {}
): TelegramTemplateResult {
  let lines: string[] = [];

  // 🎨 ENHANCEMENT: Use visual badges in notifications
  const statusBadge = bug.status ? getStatusBadge(bug.status) : '\\-';
  const severityBadge = bug.severity ? getSeverityBadge(bug.severity) : '\\-';
  const priorityBadge = bug.priority ? getPriorityBadge(bug.priority) : '\\-';

  switch (event) {
    case 'bug_assigned':
      lines = [
        '🚨 *Bug Assigned to You*',
        `*#${escapeMarkdown(bug.id)} — ${escapeMarkdown(bug.title)}*`,
        `*Project:* ${escapeMarkdown(bug.project_name || '-')}`,
        '',
        `${statusBadge}`,
        `${priorityBadge}  •  ${severityBadge}`,
        '',
        `_${escapeMarkdown(bug.summary || '')}_`,
      ];
      break;
    case 'bug_status_changed':
      const oldStatusBadge = bug.old_status
        ? getStatusBadge(bug.old_status)
        : '\\-';
      lines = [
        '📍 *Status Updated*',
        `*#${escapeMarkdown(bug.id)} — ${escapeMarkdown(bug.title)}*`,
        '',
        `${oldStatusBadge}  →  ${statusBadge}`,
        '',
        `_${escapeMarkdown(bug.summary || '')}_`,
      ];
      break;
    case 'bug_commented':
      lines = [
        '💬 *New Comment on Bug*',
        `*#${escapeMarkdown(bug.id)} — ${escapeMarkdown(bug.title)}*`,
        `*By:* ${escapeMarkdown(actors.comment_author || '-')}`,
        '',
        `*Excerpt:* _${escapeMarkdown(extras.comment_excerpt || '')}_`,
      ];
      break;
    case 'bug_created':
      lines = [
        '🆕 *New Bug Created*',
        `*#${escapeMarkdown(bug.id)} — ${escapeMarkdown(bug.title)}*`,
        `*Project:* ${escapeMarkdown(bug.project_name || '-')}`,
        '',
        `${priorityBadge}  •  ${severityBadge}`,
        `*Reporter:* ${escapeMarkdown(actors.reporter || '-')}`,
        '',
        `_${escapeMarkdown(bug.summary || '')}_`,
      ];
      break;
    case 'bug_updated':
      lines = [
        '🔁 *Bug Updated*',
        `*#${escapeMarkdown(bug.id)} — ${escapeMarkdown(bug.title)}*`,
        `*Changed by:* ${escapeMarkdown(actors.updated_by || '-')}`,
        `*Changes:* _${escapeMarkdown(extras.change_summary || '-')}_`,
      ];
      break;
    default:
      lines = [
        '*TrackWise — Bug Notification*',
        '',
        `*Project:* ${escapeMarkdown(bug.project_name || '-')}`,
        `*Bug:* #${escapeMarkdown(bug.id)} — *${escapeMarkdown(bug.title)}*`,
        '',
        `${statusBadge}`,
        `${priorityBadge}  •  ${severityBadge}`,
        `*Assigned to:* ${escapeMarkdown(actors.assigned_user || '-')}`,
        '',
        '*Summary*',
        `_${escapeMarkdown(bug.summary || '')}_`,
      ];
      if (extras.notification_message) {
        lines.push('');
        lines.push(escapeMarkdown(extras.notification_message));
      }
      break;
  }

  if (bug.url) {
    lines.push('');
    lines.push(`[View bug details](${bug.url})`);
  }

  return {
    text: lines.join('\n'),
    parse_mode: 'Markdown',
    reply_markup: bugActionsKeyboard(bug),
    disable_web_page_preview: true,
  };
}

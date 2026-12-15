/**
 * Production-Grade API Client
 *
 * Works seamlessly with AuthContext for secure, memory-only token storage.
 * All authentication is handled by AuthContext - this client just makes requests.
 */

import type { Bug, Comment, User } from '@shared/schema';
import { logger } from './logger';

// API Base URL
const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5002';

// ============================================
// TYPES
// ============================================

export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  message?: string;
  errors?: unknown[];
  total?: number;
}

export interface BugWithRelations extends Omit<
  Bug,
  'reporterId' | 'assigneeId'
> {
  reporter: { id: string; name: string } | null;
  assignee: { id: string; name: string } | null;
  comments?: CommentWithUser[];
  activityLogs?: ActivityLogWithUser[];
  attachments?: unknown[];
}

export interface CommentWithUser extends Comment {
  user: { id: string; name: string } | null;
}

export interface ActivityLogWithUser {
  id: string;
  bugId: string;
  userId: string;
  action: string;
  field: string | null;
  oldValue: string | null;
  newValue: string | null;
  createdAt: Date;
  user: { id: string; name: string } | null;
}

export interface BugFilters {
  status?: string;
  priority?: string;
  severity?: string;
  environment?: string;
  service?: string;
  projectName?: string;
  assignee?: string;
  reporter?: string;
  search?: string;
  dateFrom?: string;
  dateTo?: string;
  myBugsOnly?: boolean;
  limit?: number;
  offset?: number;
}

export interface CreateBugData {
  title: string;
  description: string;
  stepsToReproduce?: string;
  expectedBehavior?: string;
  actualBehavior?: string;
  status?: string; // Dynamic status from bug_parameters
  priority?: string;
  severity?: string;
  environment?: string;
  projectName: string;
  service?: string | null;
  serviceType?: string | null;
  assigneeId?: string;
  browser?: string;
  version?: string;
  tags?: string[];
}

export interface UpdateBugData extends Partial<CreateBugData> {}

export interface CreateCommentData {
  content: string;
}

export interface AuthUser {
  id: string;
  username: string;
  email: string;
  fullName: string | null;
  profilePicture?: string | null;
  role: 'superadmin' | 'admin' | 'qa' | 'be' | 'fe' | 'mobile' | 'pm';
  permissions?: string[];
}

export interface DashboardStats {
  totalBugs: number;
  newBugs: number;
  inProgress: number;
  testing: number;
  resolved: number;
  closed: number;
  critical: number;
  high: number;
  medium: number;
  low: number;
  trends?: Array<{
    week: string;
    opened: number;
    closed: number;
  }>;
  projectBreakdown?: Array<{
    name: string;
    count: number;
  }>;
}

// ============================================
// API CLIENT
// ============================================

/**
 * Get access token from AuthContext's memory storage
 * This is exported from AuthContext and should be set by it
 */
let getAccessToken: (() => string | null) | null = null;

export function setAccessTokenGetter(getter: () => string | null) {
  getAccessToken = getter;
}

/**
 * Extended request options with signal support
 */
interface ExtendedRequestOptions extends RequestInit {
  signal?: AbortSignal;
}

/**
 * Make authenticated API request
 * Uses access token from memory (managed by AuthContext)
 * Supports AbortController signal for request cancellation
 */
async function request<T>(
  endpoint: string,
  options?: ExtendedRequestOptions
): Promise<ApiResponse<T>> {
  try {
    const token = getAccessToken?.();

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...((options?.headers as Record<string, string>) || {}),
    };

    // Add Authorization header if token exists
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    logger.apiLog('API Request', {
      endpoint,
      method: options?.method || 'GET',
    });

    const response = await fetch(`${API_BASE_URL}${endpoint}`, {
      ...options,
      credentials: 'include', // Include cookies (refresh token)
      headers,
      signal: options?.signal, // Support AbortController
    });

    logger.apiLog('API Response', {
      endpoint,
      status: response.status,
      ok: response.ok,
    });

    const data = await response.json();

    if (!response.ok) {
      logger.error('API Error', { endpoint, status: response.status, data });
      throw new Error(data.message || 'API request failed');
    }

    return data;
  } catch (error) {
    logger.error('API Request Failed', { endpoint, error });
    throw error;
  }
}

// ============================================
// BUG ENDPOINTS
// ============================================

export async function getBugs(
  filters?: BugFilters
): Promise<ApiResponse<BugWithRelations[]>> {
  const params = new URLSearchParams();

  if (filters) {
    Object.entries(filters).forEach(([key, value]) => {
      if (value) params.append(key, String(value));
    });
  }

  const queryString = params.toString();
  const endpoint = queryString ? `/api/bugs?${queryString}` : '/api/bugs';

  return request<BugWithRelations[]>(endpoint);
}

export async function getBug(
  id: string
): Promise<ApiResponse<BugWithRelations>> {
  return request<BugWithRelations>(`/api/bugs/${id}`);
}

export async function createBug(
  data: CreateBugData
): Promise<ApiResponse<Bug>> {
  return request<Bug>('/api/bugs', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function updateBug(
  id: string,
  data: UpdateBugData
): Promise<ApiResponse<Bug>> {
  return request<Bug>(`/api/bugs/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
}

export async function deleteBug(id: string): Promise<ApiResponse<void>> {
  return request<void>(`/api/bugs/${id}`, {
    method: 'DELETE',
  });
}

// ============================================
// COMMENT ENDPOINTS
// ============================================

export async function getComments(
  bugId: string
): Promise<ApiResponse<CommentWithUser[]>> {
  return request<CommentWithUser[]>(`/api/bugs/${bugId}/comments`);
}

export async function createComment(
  bugId: string,
  data: CreateCommentData
): Promise<ApiResponse<Comment>> {
  return request<Comment>(`/api/bugs/${bugId}/comments`, {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function deleteComment(id: string): Promise<ApiResponse<void>> {
  return request<void>(`/api/comments/${id}`, {
    method: 'DELETE',
  });
}

// ============================================
// USER ENDPOINTS
// ============================================

export async function getUsers(): Promise<ApiResponse<User[]>> {
  return request<User[]>('/api/users');
}

export async function getCurrentUser(): Promise<ApiResponse<User>> {
  return request<User>('/api/me');
}

// ============================================
// ANALYTICS ENDPOINTS
// ============================================

export async function getDashboardStats(): Promise<
  ApiResponse<DashboardStats>
> {
  return request<DashboardStats>('/api/analytics/dashboard');
}

// ============================================
// ACTIVITY LOG ENDPOINTS
// ============================================

export async function getActivityLogs(
  bugId: string
): Promise<ApiResponse<ActivityLogWithUser[]>> {
  return request<ActivityLogWithUser[]>(`/api/bugs/${bugId}/activity`);
}

// ============================================
// ATTACHMENT ENDPOINTS
// ============================================

export async function uploadAttachments(
  bugId: string,
  files: File[]
): Promise<ApiResponse<unknown[]>> {
  const token = getAccessToken?.();
  const formData = new FormData();

  files.forEach((file) => {
    formData.append('files', file);
  });

  const response = await fetch(
    `${API_BASE_URL}/api/bugs/${bugId}/attachments`,
    {
      method: 'POST',
      credentials: 'include',
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: formData,
    }
  );

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.message || 'Upload failed');
  }

  return data;
}

export async function getAttachments(
  bugId: string
): Promise<ApiResponse<unknown[]>> {
  return request<unknown[]>(`/api/bugs/${bugId}/attachments`);
}

export async function deleteAttachment(
  attachmentId: string
): Promise<ApiResponse<void>> {
  return request<void>(`/api/attachments/${attachmentId}`, {
    method: 'DELETE',
  });
}

// ============================================
// NOTIFICATION ENDPOINTS
// ============================================

export async function getNotifications(): Promise<ApiResponse<any[]>> {
  return request<any[]>('/api/notifications');
}

export async function getUnreadNotificationCount(): Promise<
  ApiResponse<{ count: number }>
> {
  return request<{ count: number }>('/api/notifications/unread-count');
}

export async function markNotificationAsRead(
  notificationId: string
): Promise<ApiResponse<void>> {
  return request<void>(`/api/notifications/${notificationId}/read`, {
    method: 'PATCH',
  });
}

export async function markAllNotificationsAsRead(): Promise<ApiResponse<void>> {
  return request<void>('/api/notifications/read-all', {
    method: 'PATCH',
  });
}

// ============================================
// ROLES & PERMISSIONS ENDPOINTS
// ============================================

export async function getPermissions(): Promise<ApiResponse<any[]>> {
  return request<any[]>('/api/permissions');
}

export async function getRoles(): Promise<ApiResponse<any[]>> {
  return request<any[]>('/api/roles');
}

export async function createRole(data: any): Promise<ApiResponse<any>> {
  return request<any>('/api/roles', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function updateRole(
  id: string,
  data: any
): Promise<ApiResponse<any>> {
  return request<any>(`/api/roles/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}

export async function deleteRole(id: string): Promise<ApiResponse<void>> {
  return request<void>(`/api/roles/${id}`, {
    method: 'DELETE',
  });
}

// ============================================
// PARAMETERS ENDPOINTS
// ============================================

export async function getParameters(): Promise<ApiResponse<any[]>> {
  return request<any[]>('/api/parameters');
}

export async function getAllParameters(): Promise<ApiResponse<any[]>> {
  return request<any[]>('/api/parameters?showInactive=true');
}

export async function createParameter(data: any): Promise<ApiResponse<any>> {
  return request<any>('/api/parameters', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function updateParameter(
  id: string,
  data: any
): Promise<ApiResponse<any>> {
  return request<any>(`/api/parameters/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}

export async function deleteParameter(id: string): Promise<ApiResponse<void>> {
  return request<void>(`/api/parameters/${id}`, {
    method: 'DELETE',
  });
}

export async function getParameterOptions(
  field: string
): Promise<ApiResponse<string[]>> {
  return request<string[]>(`/api/parameters/options/${field}`);
}

// ============================================
// ADMIN USER MANAGEMENT ENDPOINTS
// ============================================

export async function getAllUsersAdmin(): Promise<ApiResponse<User[]>> {
  return request<User[]>('/api/admin/users');
}

export async function createUserAdmin(data: any): Promise<ApiResponse<User>> {
  return request<User>('/api/admin/users', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function updateUserAdmin(
  id: string,
  data: any
): Promise<ApiResponse<User>> {
  return request<User>(`/api/admin/users/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}

export async function deleteUserAdmin(id: string): Promise<ApiResponse<void>> {
  return request<void>(`/api/admin/users/${id}`, {
    method: 'DELETE',
  });
}

// ============================================
// PROFILE ENDPOINTS
// ============================================

export async function updateProfile(data: {
  fullName?: string;
  email?: string;
}): Promise<ApiResponse<unknown>> {
  return request<unknown>('/api/auth/profile', {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}

export async function changePassword(data: {
  currentPassword: string;
  newPassword: string;
}): Promise<ApiResponse<void>> {
  return request<void>('/api/auth/change-password', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function uploadProfilePhoto(
  photo: File
): Promise<ApiResponse<unknown>> {
  const token = getAccessToken?.();
  const formData = new FormData();
  formData.append('photo', photo);

  const response = await fetch(`${API_BASE_URL}/api/auth/profile/photo`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: formData,
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.message || 'Upload failed');
  }

  return data;
}

// ============================================
// EMAIL NOTIFICATION SETTINGS
// ============================================

export async function getEmailNotificationSettings(): Promise<
  ApiResponse<any>
> {
  return request<any>('/api/notifications/email-settings');
}

export async function updateEmailNotificationSettings(
  settings: any
): Promise<ApiResponse<any>> {
  return request<any>('/api/notifications/email-settings', {
    method: 'PUT',
    body: JSON.stringify(settings),
  });
}

export async function getEmailProviderSettings(): Promise<ApiResponse<any>> {
  return request<any>('/api/notifications/email-provider');
}

export async function updateEmailProviderSettings(
  settings: any
): Promise<ApiResponse<any>> {
  return request<any>('/api/notifications/email-provider', {
    method: 'PUT',
    body: JSON.stringify(settings),
  });
}

export async function getEmailTemplates(): Promise<ApiResponse<any>> {
  return request<any>('/api/notifications/email-templates');
}

export async function updateEmailTemplates(
  templates: any
): Promise<ApiResponse<any>> {
  return request<any>('/api/notifications/email-templates', {
    method: 'PUT',
    body: JSON.stringify(templates),
  });
}

export async function getEmailLogs(filters: any): Promise<ApiResponse<any>> {
  const params = new URLSearchParams();
  if (filters.status && filters.status !== 'all')
    params.append('status', filters.status);
  if (filters.email_type && filters.email_type !== 'all')
    params.append('email_type', filters.email_type);
  if (filters.limit) params.append('limit', filters.limit.toString());
  if (filters.offset) params.append('offset', filters.offset.toString());

  const queryString = params.toString();
  return request<any>(`/api/email/logs${queryString ? '?' + queryString : ''}`);
}

export async function testEmailNotification(): Promise<ApiResponse<any>> {
  return request<any>('/api/notifications/test-email', {
    method: 'POST',
  });
}

// ============================================
// SECURITY MONITORING
// ============================================

export async function getSecurityIncidents(
  params?: {
    status?: string;
    severity?: string;
    limit?: number;
  },
  options?: { signal?: AbortSignal }
): Promise<ApiResponse<any>> {
  const query = new URLSearchParams(params as any).toString();
  return request<any>(`/api/security/incidents${query ? `?${query}` : ''}`, {
    signal: options?.signal,
  });
}

export async function getSecurityIncident(
  id: number
): Promise<ApiResponse<any>> {
  return request<any>(`/api/security/incidents/${id}`);
}

export async function updateSecurityIncident(
  id: number,
  data: any
): Promise<ApiResponse<any>> {
  return request<any>(`/api/security/incidents/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}

export async function getSecurityStats(): Promise<ApiResponse<any>> {
  return request<any>('/api/security/stats');
}

export async function getSecurityDashboard(): Promise<ApiResponse<any>> {
  return request<any>('/api/v2/security/dashboard');
}

export async function getAuthLogs(params?: {
  userId?: number;
  action?: string;
  limit?: number;
}): Promise<ApiResponse<any>> {
  const query = new URLSearchParams(params as any).toString();
  return request<any>(`/api/security/auth-logs${query ? `?${query}` : ''}`);
}

export async function getFailedLoginAttempts(params?: {
  ip?: string;
  limit?: number;
}): Promise<ApiResponse<any>> {
  const query = new URLSearchParams(params as any).toString();
  return request<any>(`/api/security/failed-logins${query ? `?${query}` : ''}`);
}

export async function getRateLimitStatus(): Promise<ApiResponse<any>> {
  return request<any>('/api/security/rate-limit-status');
}

export async function getSuspiciousActivity(): Promise<ApiResponse<any>> {
  return request<any>('/api/security/suspicious-activity');
}

export async function getThreatLevel(): Promise<ApiResponse<any>> {
  return request<any>('/api/security/threat-level');
}

export async function getSecurityAlerts(): Promise<ApiResponse<any>> {
  return request<any>('/api/security/alerts');
}

export async function acknowledgeSecurityAlert(
  id: number
): Promise<ApiResponse<any>> {
  return request<any>(`/api/security/alerts/${id}/acknowledge`, {
    method: 'POST',
  });
}

export async function getSecurityConfig(): Promise<ApiResponse<any>> {
  return request<any>('/api/security/config');
}

export async function updateSecurityConfig(
  config: any
): Promise<ApiResponse<any>> {
  return request<any>('/api/security/config', {
    method: 'PUT',
    body: JSON.stringify(config),
  });
}

// ============================================
// TELEGRAM INTEGRATION
// ============================================

export async function getTelegramUsers(): Promise<ApiResponse<any>> {
  return request<any>('/api/telegram/users');
}

export async function linkTelegramAccount(
  telegramUserId: number,
  username?: string
): Promise<ApiResponse<any>> {
  return request<any>('/api/telegram/link', {
    method: 'POST',
    body: JSON.stringify({ telegramUserId, username }),
  });
}

export async function unlinkTelegramAccount(): Promise<ApiResponse<any>> {
  return request<any>('/api/telegram/unlink', {
    method: 'POST',
  });
}

export async function sendTelegramTestMessage(
  userId: number,
  message: string
): Promise<ApiResponse<any>> {
  return request<any>('/api/telegram/test-message', {
    method: 'POST',
    body: JSON.stringify({ userId, message }),
  });
}

// New test telegram message API (with flexible parameters)
export async function testTelegramMessage(testData: {
  telegram_user_id?: string;
  telegram_chat_id?: string;
  message: string;
}): Promise<ApiResponse<any>> {
  return request<any>('/api/telegram/test-message', {
    method: 'POST',
    body: JSON.stringify(testData),
  });
}

export async function getTelegramNotificationSettings(): Promise<
  ApiResponse<any>
> {
  return request<any>('/api/telegram/notification-settings');
}

export async function updateTelegramNotificationSettings(
  settings: any
): Promise<ApiResponse<any>> {
  return request<any>('/api/telegram/notification-settings', {
    method: 'PUT',
    body: JSON.stringify(settings),
  });
}

export async function getTelegramUserSettings(): Promise<ApiResponse<any>> {
  return request<any>('/api/telegram/user-settings');
}

export async function updateTelegramUserSettings(
  settings: any
): Promise<ApiResponse<any>> {
  return request<any>('/api/telegram/user-settings', {
    method: 'PUT',
    body: JSON.stringify(settings),
  });
}

export async function getTelegramProviderSettings(): Promise<ApiResponse<any>> {
  return request<any>('/api/telegram/settings');
}

export async function updateTelegramProviderSettings(
  settings: any
): Promise<ApiResponse<any>> {
  return request<any>('/api/telegram/settings', {
    method: 'PUT',
    body: JSON.stringify(settings),
  });
}

export async function getTelegramLogs(filters: any): Promise<ApiResponse<any>> {
  const params = new URLSearchParams();
  if (filters.status && filters.status !== 'all')
    params.append('status', filters.status);
  if (filters.messageType && filters.messageType !== 'all')
    params.append('messageType', filters.messageType);
  if (filters.limit) params.append('limit', filters.limit.toString());
  if (filters.offset) params.append('offset', filters.offset.toString());

  const queryString = params.toString();
  return request<any>(
    `/api/telegram/logs${queryString ? '?' + queryString : ''}`
  );
}

export async function getTelegramAnalytics(): Promise<ApiResponse<any>> {
  return request<any>('/api/telegram/analytics');
}

export async function getTelegramStats(): Promise<ApiResponse<any>> {
  return request<any>('/api/telegram/stats');
}

export async function getTelegramBotInfo(): Promise<ApiResponse<any>> {
  return request<any>('/api/telegram/bot-info');
}

export async function getTelegramUpdates(): Promise<ApiResponse<any>> {
  return request<any>('/api/telegram/updates');
}

export async function getTelegramWebhookInfo(): Promise<ApiResponse<any>> {
  return request<any>('/api/telegram/webhook-info');
}

export async function setTelegramWebhook(
  url: string
): Promise<ApiResponse<any>> {
  return request<any>('/api/telegram/set-webhook', {
    method: 'POST',
    body: JSON.stringify({ url }),
  });
}

export async function generateTelegramConnectToken(): Promise<
  ApiResponse<any>
> {
  return request<any>('/api/telegram/generate-connect-token', {
    method: 'POST',
  });
}

// ============================================
// FILE UPLOAD MONITORING
// ============================================

export async function getUploadStats(): Promise<ApiResponse<any>> {
  return request<any>('/api/uploads/stats');
}

export async function getUploadHistory(params?: {
  userId?: number;
  limit?: number;
}): Promise<ApiResponse<any>> {
  const query = new URLSearchParams(params as any).toString();
  return request<any>(`/api/uploads/history${query ? `?${query}` : ''}`);
}

export async function scanUploadForMalware(
  fileId: number
): Promise<ApiResponse<any>> {
  return request<any>(`/api/uploads/${fileId}/scan`, {
    method: 'POST',
  });
}

// ============================================
// EXPORT LEGACY API OBJECT (for compatibility)
// ============================================

export const api = {
  // Bugs
  getBugs,
  getBug,
  createBug,
  updateBug,
  deleteBug,

  // Comments
  getComments,
  createComment,
  deleteComment,

  // Users
  getUsers,
  getCurrentUser,
  getAllUsersAdmin,
  createUserAdmin,
  updateUserAdmin,
  deleteUserAdmin,
  updateProfile,
  changePassword,
  uploadProfilePhoto,

  // Dashboard
  getDashboardStats,
  getActivityLogs,

  // Attachments
  uploadAttachments,
  getAttachments,
  deleteAttachment,

  // Notifications
  getNotifications,
  getUnreadNotificationCount,
  markNotificationAsRead,
  markAllNotificationsAsRead,

  // Permissions & Roles
  getPermissions,
  getRoles,
  createRole,
  updateRole,
  deleteRole,

  // Parameters
  getParameters,
  getAllParameters,
  createParameter,
  updateParameter,
  deleteParameter,
  getParameterOptions,

  // Email Notification Settings
  getEmailNotificationSettings,
  updateEmailNotificationSettings,
  getEmailProviderSettings,
  updateEmailProviderSettings,
  getEmailTemplates,
  updateEmailTemplates,
  getEmailLogs,
  testEmailNotification,

  // Security Monitoring
  getSecurityIncidents,
  getSecurityIncident,
  updateSecurityIncident,
  getSecurityStats,
  getSecurityDashboard,
  getAuthLogs,
  getFailedLoginAttempts,
  getRateLimitStatus,
  getSuspiciousActivity,
  getThreatLevel,
  getSecurityAlerts,
  acknowledgeSecurityAlert,
  getSecurityConfig,
  updateSecurityConfig,

  // Telegram Integration
  getTelegramUsers,
  linkTelegramAccount,
  unlinkTelegramAccount,
  sendTelegramTestMessage,
  getTelegramNotificationSettings,
  updateTelegramNotificationSettings,
  getTelegramUserSettings,
  updateTelegramUserSettings,
  getTelegramProviderSettings,
  updateTelegramProviderSettings,
  getTelegramLogs,
  getTelegramAnalytics,
  getTelegramStats,
  getTelegramBotInfo,
  getTelegramUpdates,
  getTelegramWebhookInfo,
  setTelegramWebhook,
  generateTelegramConnectToken,

  // File Upload Monitoring
  getUploadStats,
  getUploadHistory,
  scanUploadForMalware,
};

export type { Bug, Comment, User };

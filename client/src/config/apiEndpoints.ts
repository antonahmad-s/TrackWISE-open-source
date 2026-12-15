/**
 * API Endpoints Configuration
 * External data source for API documentation
 * Extracted from component to improve maintainability
 */

import type {
  ApiSection,
  DataTypeSchema,
  ErrorExample,
} from '@/types/api-docs';
import { Shield, Bug, Settings, Mail, FileText, Bell } from 'lucide-react';

export const API_SECTIONS: ApiSection[] = [
  {
    id: 'authentication',
    title: 'Authentication',
    icon: Shield,
    color: 'text-blue-600 dark:text-blue-400',
    bgColor: 'bg-blue-100 dark:bg-blue-900/20',
    endpoints: [
      {
        method: 'POST',
        path: '/api/auth/login',
        description: 'User login with session authentication',
        auth: false,
        request: {
          username: 'string',
          password: 'string',
        },
        response: {
          user: 'User object',
          sessionId: 'string',
        },
      },
      {
        method: 'POST',
        path: '/api/auth/logout',
        description: 'End user session',
        auth: true,
        response: {
          message: 'string',
        },
      },
      {
        method: 'POST',
        path: '/api/auth/check',
        description: 'Verify current session',
        auth: true,
        response: {
          user: 'User object',
        },
      },
      {
        method: 'POST',
        path: '/api/auth/forgot-password',
        description: 'Request password reset email',
        auth: false,
        request: {
          email: 'string',
        },
        response: {
          message: 'string',
        },
      },
      {
        method: 'POST',
        path: '/api/auth/reset-password',
        description: 'Reset password with token',
        auth: false,
        request: {
          token: 'string',
          newPassword: 'string',
        },
        response: {
          message: 'string',
        },
      },
    ],
  },
  {
    id: 'bugs',
    title: 'Bug Management',
    icon: Bug,
    color: 'text-red-600 dark:text-red-400',
    bgColor: 'bg-red-100 dark:bg-red-900/20',
    endpoints: [
      {
        method: 'GET',
        path: '/api/bugs',
        description: 'List all bugs with filters',
        auth: true,
        queryParams: {
          status: 'string (optional)',
          priority: 'string (optional)',
          assignedTo: 'number (optional)',
          page: 'number (optional)',
          limit: 'number (optional)',
        },
        response: {
          bugs: 'Bug[]',
          total: 'number',
        },
      },
      {
        method: 'GET',
        path: '/api/bugs/:id',
        description: 'Get bug details with relations',
        auth: true,
        response: {
          bug: 'Bug object with comments and attachments',
        },
      },
      {
        method: 'POST',
        path: '/api/bugs',
        description: 'Create new bug report',
        auth: true,
        request: {
          title: 'string',
          description: 'string',
          priority: 'string',
          environment: 'string',
          serviceType: 'string',
        },
        response: {
          bug: 'Bug object',
        },
      },
      {
        method: 'PATCH',
        path: '/api/bugs/:id',
        description: 'Update bug details',
        auth: true,
        request: 'Partial bug object',
        response: {
          bug: 'Updated bug object',
        },
      },
      {
        method: 'DELETE',
        path: '/api/bugs/:id',
        description: 'Delete bug report',
        auth: true,
        response: {
          message: 'string',
        },
      },
    ],
  },
  {
    id: 'security',
    title: 'Security',
    icon: Shield,
    color: 'text-purple-600 dark:text-purple-400',
    bgColor: 'bg-purple-100 dark:bg-purple-900/20',
    endpoints: [
      {
        method: 'GET',
        path: '/api/security/dashboard',
        description: 'Get security dashboard metrics',
        auth: true,
        permission: 'security.view',
        response: {
          totalIncidents: 'number',
          criticalIncidents: 'number',
          resolvedIncidents: 'number',
          recentIncidents: 'Incident[]',
        },
      },
      {
        method: 'GET',
        path: '/api/security/incidents',
        description: 'List all security incidents',
        auth: true,
        permission: 'security.view',
        response: {
          incidents: 'Incident[]',
        },
      },
      {
        method: 'POST',
        path: '/api/security/incidents',
        description: 'Create security incident',
        auth: true,
        permission: 'security.create',
        request: {
          title: 'string',
          description: 'string',
          severity: 'low | medium | high | critical',
          type: 'string',
        },
        response: {
          incident: 'Incident object',
        },
      },
      {
        method: 'GET',
        path: '/api/security/auth-logs',
        description: 'Get authentication audit logs',
        auth: true,
        permission: 'security.view',
        response: {
          logs: 'AuthLog[]',
        },
      },
    ],
  },
  {
    id: 'roles',
    title: 'Roles & Permissions',
    icon: Settings,
    color: 'text-green-600 dark:text-green-400',
    bgColor: 'bg-green-100 dark:bg-green-900/20',
    endpoints: [
      {
        method: 'GET',
        path: '/api/permissions',
        description: 'List all available permissions',
        auth: true,
        response: {
          permissions: 'Permission[]',
        },
      },
      {
        method: 'GET',
        path: '/api/roles',
        description: 'List all roles',
        auth: true,
        response: {
          roles: 'Role[]',
        },
      },
      {
        method: 'POST',
        path: '/api/roles',
        description: 'Create custom role',
        auth: true,
        permission: 'roles.create',
        request: {
          name: 'string',
          displayName: 'string',
          description: 'string',
          permissions: 'string[]',
          color: 'string',
        },
        response: {
          role: 'Role object',
        },
      },
      {
        method: 'PUT',
        path: '/api/roles/:id',
        description: 'Update role',
        auth: true,
        permission: 'roles.edit',
        request: 'Partial role object',
        response: {
          role: 'Updated role object',
        },
      },
      {
        method: 'DELETE',
        path: '/api/roles/:id',
        description: 'Delete custom role',
        auth: true,
        permission: 'roles.delete',
        response: {
          message: 'string',
        },
      },
    ],
  },
  {
    id: 'email',
    title: 'Email Templates',
    icon: Mail,
    color: 'text-orange-600 dark:text-orange-400',
    bgColor: 'bg-orange-100 dark:bg-orange-900/20',
    endpoints: [
      {
        method: 'GET',
        path: '/api/email-templates',
        description: 'List all email templates',
        auth: true,
        permission: 'email.view',
        response: {
          templates: 'EmailTemplate[]',
        },
      },
      {
        method: 'POST',
        path: '/api/email-templates',
        description: 'Create email template',
        auth: true,
        permission: 'email.edit',
        request: {
          name: 'string',
          subject: 'string',
          body: 'string (HTML)',
          type: 'notification | welcome | alert | report',
          isActive: 'boolean',
        },
        response: {
          template: 'EmailTemplate object',
        },
      },
      {
        method: 'PUT',
        path: '/api/email-templates/:id',
        description: 'Update email template',
        auth: true,
        permission: 'email.edit',
        request: 'Partial template object',
        response: {
          template: 'Updated template object',
        },
      },
      {
        method: 'DELETE',
        path: '/api/email-templates/:id',
        description: 'Delete email template',
        auth: true,
        permission: 'email.delete',
        response: {
          message: 'string',
        },
      },
      {
        method: 'POST',
        path: '/api/email-templates/:id/test',
        description: 'Send test email with template',
        auth: true,
        permission: 'email.edit',
        request: {
          recipientEmail: 'string',
        },
        response: {
          message: 'string',
        },
      },
    ],
  },
  {
    id: 'uploads',
    title: 'File Uploads',
    icon: FileText,
    color: 'text-cyan-600 dark:text-cyan-400',
    bgColor: 'bg-cyan-100 dark:bg-cyan-900/20',
    endpoints: [
      {
        method: 'GET',
        path: '/api/uploads/stats',
        description: 'Get upload statistics',
        auth: true,
        permission: 'settings.view',
        response: {
          totalUploads: 'number',
          todayUploads: 'number',
          malwareDetected: 'number',
          averageFileSize: 'number',
        },
      },
      {
        method: 'GET',
        path: '/api/uploads/history',
        description: 'Get upload history',
        auth: true,
        permission: 'settings.view',
        queryParams: {
          scanStatus: 'clean | infected | pending (optional)',
          page: 'number (optional)',
          limit: 'number (optional)',
        },
        response: {
          uploads: 'Upload[]',
          total: 'number',
        },
      },
      {
        method: 'POST',
        path: '/api/uploads/:id/scan',
        description: 'Trigger manual malware scan',
        auth: true,
        permission: 'settings.edit',
        response: {
          scanResult: 'ScanResult object',
        },
      },
    ],
  },
  {
    id: 'notifications',
    title: 'Notifications',
    icon: Bell,
    color: 'text-yellow-600 dark:text-yellow-400',
    bgColor: 'bg-yellow-100 dark:bg-yellow-900/20',
    endpoints: [
      {
        method: 'GET',
        path: '/api/notifications',
        description: 'Get user notifications',
        auth: true,
        response: {
          notifications: 'Notification[]',
        },
      },
      {
        method: 'GET',
        path: '/api/notifications/unread-count',
        description: 'Get unread notification count',
        auth: true,
        response: {
          count: 'number',
        },
      },
      {
        method: 'PATCH',
        path: '/api/notifications/:id/read',
        description: 'Mark notification as read',
        auth: true,
        response: {
          message: 'string',
        },
      },
      {
        method: 'PATCH',
        path: '/api/notifications/read-all',
        description: 'Mark all notifications as read',
        auth: true,
        response: {
          message: 'string',
        },
      },
    ],
  },
];

export const DATA_TYPES: Record<string, DataTypeSchema> = {
  user: {
    id: 'number',
    username: 'string',
    email: 'string',
    fullName: 'string',
    role: 'string',
    profilePicture: 'string | null',
    createdAt: 'Date',
  },
  bug: {
    id: 'number',
    bugNumber: 'string',
    title: 'string',
    description: 'string',
    status: 'string',
    priority: 'string',
    environment: 'string',
    serviceType: 'string',
    reportedBy: 'number',
    assignedTo: 'number | null',
    createdAt: 'Date',
    updatedAt: 'Date',
  },
  role: {
    id: 'string',
    name: 'string',
    displayName: 'string',
    description: 'string',
    permissions: 'string[]',
    isSystem: 'boolean',
    color: 'string',
    sortOrder: 'number',
    userCount: 'number',
  },
  permission: {
    id: 'string',
    name: 'string',
    description: 'string',
    category: 'string',
  },
};

export const ERROR_EXAMPLES: Record<number, ErrorExample> = {
  400: {
    success: false,
    message: 'Validation error',
    errors: {
      field: 'error message',
    },
  },
  401: {
    success: false,
    message: 'Authentication required',
  },
  403: {
    success: false,
    message: 'Insufficient permissions',
  },
  404: {
    success: false,
    message: 'Resource not found',
  },
  500: {
    success: false,
    message: 'Internal server error',
    error: 'error details (dev mode only)',
  },
};

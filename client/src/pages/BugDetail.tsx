import React, { useState, useEffect, useMemo } from 'react';
import { useRoute, useLocation } from 'wouter';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeSanitize from 'rehype-sanitize';
import {
  formatDateTime,
  formatDistanceFromNow,
  parseAPIDate,
} from '@/lib/date';
import {
  ArrowLeft,
  Edit,
  Trash2,
  MessageSquare,
  Paperclip,
  Clock,
  User,
  Calendar,
  Upload,
  Download,
  X,
  Loader2,
  GitBranch,
  AlertCircle,
  Link2,
  ExternalLink,
  Eye,
  Code,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { StatusBadge } from '@/components/StatusBadge';
import { PriorityBadge } from '@/components/PriorityBadge';
import { SeverityBadge } from '@/components/SeverityBadge';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Separator } from '@/components/ui/separator';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { CommentItem } from '@/components/CommentItem';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { useToast } from '@/hooks/use-toast';
import { api } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { hasPermission } from '@/lib/permissions';
import {
  normalizeStatusValue,
  normalizePriorityValue,
  normalizeSeverityValue,
  formatEnvironmentLabel,
  normalizeEnvironmentOptions,
  sanitizeEnvironmentOption,
} from '@shared/normalizers';
import { getParameterDisplayValue } from '@shared/parameter-utils';
import { logger } from '@/lib/logger';

const extractOptionValues = (options: unknown[] | undefined): string[] => {
  if (!Array.isArray(options)) return [];
  return options
    .map((option) => {
      if (typeof option === 'string') {
        return option.trim();
      }
      if (option && typeof option === 'object') {
        const value =
          typeof (option as Record<string, unknown>).value === 'string'
            ? ((option as Record<string, unknown>).value as string).trim()
            : typeof (option as Record<string, unknown>).label === 'string'
              ? ((option as Record<string, unknown>).label as string).trim()
              : '';
        return value;
      }
      return '';
    })
    .filter((value) => Boolean(value)) as string[];
};

const dedupeCaseInsensitive = (values: string[]): string[] => {
  const seen = new Set<string>();
  const result: string[] = [];

  values.forEach((val) => {
    const key = val.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(val);
    }
  });

  return result;
};

const pickOptionCaseInsensitive = (options: string[], value: string) => {
  if (!value) return '';
  const lower = value.toLowerCase();
  return options.find((opt) => opt.toLowerCase() === lower) || value;
};

const safeMapOptions = (options: unknown): string[] => {
  if (Array.isArray(options)) {
    return options.map(String);
  }
  if (typeof options === 'string') {
    try {
      const parsed = JSON.parse(options);
      if (Array.isArray(parsed)) {
        return parsed.map(String);
      }
    } catch {
      // ignore
    }
  }
  return [];
};

const safeDateToISO = (timestamp: unknown): string | undefined => {
  if (!timestamp) return undefined;
  try {
    const date = new Date(Number(timestamp) * 1000);
    if (isNaN(date.getTime())) return undefined;
    return date.toISOString();
  } catch {
    return undefined;
  }
};

const safeFormatDate = (value: unknown): string => {
  if (!value) return '';
  try {
    const date = new Date(value as string | number | Date);
    if (isNaN(date.getTime())) return '';
    return date.toLocaleDateString();
  } catch {
    return '';
  }
};

const safeFormatDateTime = (value: unknown): string => {
  if (!value) return '';
  try {
    const date = new Date(value as string | number | Date);
    if (isNaN(date.getTime())) return '';
    return date.toLocaleString();
  } catch {
    return '';
  }
};

const isLikelyUrl = (value: unknown): value is string => {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  return /^(https?:\/\/|www\.)/i.test(trimmed);
};

const toSafeUrl = (value: string): string => {
  if (/^https?:\/\//i.test(value)) return value.trim();
  return `https://${value.trim()}`;
};

export default function BugDetail() {
  const { user } = useAuth();
  const [, params] = useRoute('/bugs/:id');
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const bugId = params?.id;

  logger.info('BugDetail: Rendering with bugId:', bugId);

  // Helper to get display ID - prioritize sheetRowId from sheet imports
  const getBugDisplayId = (bug: any): string => {
    const customFields = bug.customFields || {};
    const sheetRowId = customFields.sheetRowId || customFields.sheet_row_id;

    if (sheetRowId) {
      return String(sheetRowId);
    }

    return String(bug.bugNumber);
  };

  // State
  const [newComment, setNewComment] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [isEditing, setIsEditing] = useState(false);
  const [editedStatus, setEditedStatus] = useState('');
  const [editedPriority, setEditedPriority] = useState('');
  const [editedSeverity, setEditedSeverity] = useState('');
  const [editedAssigneeId, setEditedAssigneeId] = useState('');
  const [editedService, setEditedService] = useState('');
  const [editedEnvironment, setEditedEnvironment] = useState('');
  const [editedCustomFields, setEditedCustomFields] = useState<
    Record<string, unknown>
  >({});

  // Fetch custom parameters with caching for better performance
  const { data: parametersData } = useQuery({
    queryKey: ['bug-parameters'],
    queryFn: () => api.getParameters(),
    staleTime: 5 * 60 * 1000,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
  });

  const customParameters = (parametersData?.data || [])
    .filter((p: any) => {
      // Check if parameter is active (1 or true means active)
      const isActive = p.isActive === 1 || p.isActive === true;
      // Check if it's a system field (should be excluded from custom parameters)
      const isSystem = p.isSystemField === 1 || p.isSystemField === true;
      // Only include active non-system fields
      return isActive && !isSystem;
    })
    .sort((a: any, b: any) => (a.order || 0) - (b.order || 0));

  // Status options (normalized string[])
  const statusOptions = useMemo(() => {
    const param = parametersData?.data?.find((p: any) => p.field === 'status');
    const values = extractOptionValues(param?.options as any);
    const normalized = (
      values.length
        ? values
        : [
            'Open',
            'Feedback',
            'Testing',
            'Dev Done',
            'Need Discussion',
            'Reject',
            'In Progress',
            'Improvement',
            'Duplicate',
            "Can't Reproduce",
            "Won't Fix",
            'Done',
          ]
    )
      .map((v) => normalizeStatusValue(v))
      .filter(Boolean);
    // remove duplicate
    return Array.from(new Set(normalized));
  }, [parametersData]);

  // Priority options (normalized string[])
  const priorityOptions = useMemo(() => {
    const param = parametersData?.data?.find(
      (p: any) => p.field === 'priority'
    );
    const values = extractOptionValues(param?.options as any);
    const normalized = (
      values.length ? values : ['critical', 'high', 'medium', 'low']
    )
      .map((v) => normalizePriorityValue(v))
      .filter(Boolean);
    return Array.from(new Set(normalized));
  }, [parametersData]);

  // Severity options (normalized string[])
  const severityOptions = useMemo(() => {
    const param = parametersData?.data?.find(
      (p: any) => p.field === 'severity'
    );
    const values = extractOptionValues(param?.options as any);
    const normalized = (
      values.length ? values : ['critical', 'major', 'minor', 'trivial']
    )
      .map((v) => normalizeSeverityValue(v))
      .filter(Boolean);
    return Array.from(new Set(normalized));
  }, [parametersData]);

  // Fetch bug details
  const {
    data: bugResponse,
    isLoading: isBugLoading,
    error: bugError,
  } = useQuery({
    queryKey: ['bug', bugId],
    queryFn: () => api.getBug(bugId!),
    enabled: !!bugId,
  });

  const bug = bugResponse?.data;

  const environmentOptions = useMemo(() => {
    const param = parametersData?.data?.find(
      (p: any) => p.field === 'environment'
    );
    const values = extractOptionValues(param?.options as any);
    const canonical = normalizeEnvironmentOptions(values, [
      'production',
      'staging',
      'uat',
    ]);

    // Only include bug environment if bug is loaded and has environment
    const bugEnv = sanitizeEnvironmentOption(
      bug && typeof bug.environment === 'string' ? bug.environment : undefined
    );
    const hasBugEnv =
      !!bugEnv &&
      canonical.some((opt) => opt.toLowerCase() === bugEnv.toLowerCase());

    return hasBugEnv
      ? canonical
      : bugEnv
        ? dedupeCaseInsensitive([...canonical, bugEnv])
        : canonical;
  }, [parametersData, bug]);

  const serviceOptions = useMemo(() => {
    const param = parametersData?.data?.find((p: any) => p.field === 'service');
    const fromApi = extractOptionValues(param?.options as any).map((v) =>
      v.trim()
    );
    const dedupedApi = dedupeCaseInsensitive(fromApi);

    // Only include bug service if bug is loaded and has service
    const bugService = bug
      ? typeof bug.service === 'string'
        ? bug.service.trim()
        : ''
      : '';
    const matched =
      bugService &&
      dedupedApi.find((opt) => opt.toLowerCase() === bugService.toLowerCase());

    if (matched) return dedupedApi;
    return bugService
      ? dedupeCaseInsensitive([...dedupedApi, bugService])
      : dedupedApi;
  }, [parametersData, bug]);

  // Initialize edit states when bug data / options load
  useEffect(() => {
    if (!bug) return;

    const normalizedStatus = normalizeStatusValue(bug.status || '');
    const normalizedPriority = normalizePriorityValue(bug.priority || '');
    const normalizedSeverity = normalizeSeverityValue(bug.severity || '');

    const validStatus =
      (normalizedStatus && statusOptions.includes(normalizedStatus)
        ? normalizedStatus
        : statusOptions[0]) || 'new';

    const validPriority =
      (normalizedPriority && priorityOptions.includes(normalizedPriority)
        ? normalizedPriority
        : priorityOptions[0]) || 'medium';

    const validSeverity =
      (normalizedSeverity && severityOptions.includes(normalizedSeverity)
        ? normalizedSeverity
        : severityOptions[0]) || 'minor';

    setEditedStatus(validStatus);
    setEditedPriority(validPriority);
    setEditedSeverity(validSeverity);
    setEditedAssigneeId(bug.assignee?.id || '');

    const bugService =
      typeof bug.service === 'string' ? bug.service.trim() : '';
    const matchedService = bugService
      ? pickOptionCaseInsensitive(serviceOptions, bugService)
      : serviceOptions[0] || '';
    setEditedService(matchedService.trim());

    const bugEnv =
      typeof bug.environment === 'string' ? bug.environment.trim() : '';
    const matchedEnv = bugEnv
      ? pickOptionCaseInsensitive(environmentOptions, bugEnv)
      : environmentOptions[0] || '';
    setEditedEnvironment(matchedEnv.trim());

    let parsedCustomFields = {};
    try {
      if (bug && typeof bug.customFields === 'string') {
        parsedCustomFields = JSON.parse(bug.customFields);
      } else if (
        bug &&
        typeof bug.customFields === 'object' &&
        bug.customFields !== null
      ) {
        parsedCustomFields = bug.customFields;
      }
    } catch {
      logger.error('Failed to parse custom fields');
    }
    setEditedCustomFields(parsedCustomFields);
  }, [
    bug,
    statusOptions,
    priorityOptions,
    severityOptions,
    serviceOptions,
    environmentOptions,
  ]);

  // Fetch comments
  const { data: commentsResponse, isLoading: isCommentsLoading } = useQuery({
    queryKey: ['comments', bugId],
    queryFn: () => api.getComments(bugId!),
    enabled: !!bugId,
  });

  const comments = commentsResponse?.data || [];

  // Fetch activity logs
  const { data: activityResponse, isLoading: isActivityLoading } = useQuery({
    queryKey: ['activity', bugId],
    queryFn: () => api.getActivityLogs(bugId!),
    enabled: !!bugId,
  });

  const activities = activityResponse?.data || [];

  // Fetch attachments
  const { data: attachmentsResponse } = useQuery({
    queryKey: ['attachments', bugId],
    queryFn: () => api.getAttachments(bugId!),
    enabled: !!bugId,
  });

  const attachments = attachmentsResponse?.data || [];

  // Fetch users for assignee dropdown
  const { data: usersData } = useQuery({
    queryKey: ['users'],
    queryFn: () => api.getUsers(),
    staleTime: 5 * 60 * 1000,
  });

  const users = usersData?.data || [];

  // Add comment mutation
  const addCommentMutation = useMutation({
    mutationFn: (content: string) => api.createComment(bugId!, { content }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['comments', bugId] });
      queryClient.invalidateQueries({ queryKey: ['activity', bugId] });
      setNewComment('');
      toast({
        title: 'Comment added',
        description: 'Your comment has been posted successfully.',
      });
    },
    onError: () => {
      toast({
        title: 'Error',
        description: 'Failed to add comment.',
        variant: 'destructive',
      });
    },
  });

  // Upload attachments mutation
  const uploadAttachmentsMutation = useMutation({
    mutationFn: (files: File[]) => api.uploadAttachments(bugId!, files),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['attachments', bugId] });
      queryClient.invalidateQueries({ queryKey: ['activity', bugId] });
      setFiles([]);
      toast({
        title: 'Files uploaded',
        description: 'Attachments have been uploaded successfully.',
      });
    },
    onError: () => {
      toast({
        title: 'Error',
        description: 'Failed to upload attachments.',
        variant: 'destructive',
      });
    },
  });

  // Delete attachment mutation
  const deleteAttachmentMutation = useMutation({
    mutationFn: (attachmentId: string) => api.deleteAttachment(attachmentId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['attachments', bugId] });
      toast({
        title: 'File deleted',
        description: 'Attachment has been removed.',
      });
    },
    onError: () => {
      toast({
        title: 'Error',
        description: 'Failed to delete attachment.',
        variant: 'destructive',
      });
    },
  });

  // Update bug mutation
  const updateBugMutation = useMutation({
    mutationFn: (data: Record<string, unknown>) => api.updateBug(bugId!, data),
    onSuccess: (response) => {
      const updatedBug = response?.data;

      // Keep detail cache in sync immediately so UI reflects updates (e.g., service)
      if (updatedBug) {
        queryClient.setQueryData(['bug', bugId], (prev: unknown) => ({
          ...((prev as Record<string, unknown>) || {}),
          data: {
            ...(((prev as Record<string, unknown>)?.data as Record<
              string,
              unknown
            >) || {}),
            ...updatedBug,
          },
          success: (prev as Record<string, unknown>)?.success ?? true,
          message: (prev as Record<string, unknown>)?.message,
          errors: (prev as Record<string, unknown>)?.errors,
        }));

        // Also update the bugs list cache if present
        queryClient.setQueryData(['bugs'], (prev: unknown) => {
          if (!(prev as Record<string, unknown>)?.data) return prev;
          const nextData = (
            (prev as Record<string, unknown>).data as Array<
              Record<string, unknown>
            >
          ).map((bugItem: Record<string, unknown>) =>
            bugItem.id === updatedBug.id
              ? { ...bugItem, ...updatedBug }
              : bugItem
          );
          return { ...(prev as Record<string, unknown>), data: nextData };
        });
      }

      queryClient.invalidateQueries({ queryKey: ['bug', bugId] });
      queryClient.invalidateQueries({ queryKey: ['activity', bugId] });
      queryClient.invalidateQueries({ queryKey: ['bugs'] });
      setIsEditing(false);
      toast({
        title: 'Bug updated',
        description: 'Bug has been updated successfully.',
      });
    },
    onError: (error: unknown) => {
      const errorMessage =
        (
          error as {
            response?: { data?: { message?: string } };
            message?: string;
          }
        )?.response?.data?.message ||
        (error as { message?: string })?.message ||
        'Failed to update bug.';
      toast({
        title: 'Error',
        description:
          errorMessage.includes('permission') ||
          errorMessage.includes('not allowed')
            ? 'You do not have permission to edit this bug. You can only edit bugs that you created.'
            : errorMessage,
        variant: 'destructive',
      });
    },
  });

  // Delete bug mutation
  const deleteBugMutation = useMutation({
    mutationFn: () => api.deleteBug(bugId!),
    onSuccess: () => {
      toast({
        title: 'Bug deleted',
        description: 'Bug has been deleted successfully.',
      });
      setLocation('/bugs');
    },
    onError: (error: unknown) => {
      const errorMessage =
        (
          error as {
            response?: { data?: { message?: string }; status?: number };
            message?: string;
          }
        )?.response?.data?.message ||
        (error as { message?: string })?.message ||
        'Failed to delete bug.';

      const status = (error as { response?: { status?: number } })?.response
        ?.status;

      toast({
        title: 'Error',
        description:
          status === 403 ||
          errorMessage.includes('permission') ||
          errorMessage.includes('not allowed')
            ? 'You do not have permission to delete this bug. Only the bug reporter can delete their own bugs.'
            : errorMessage,
        variant: 'destructive',
      });
    },
  });

  // Handlers
  const handleAddComment = () => {
    if (!newComment.trim()) return;
    addCommentMutation.mutate(newComment);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const newFiles = Array.from(e.target.files);

      const invalidFiles = newFiles.filter((f) => f.size > 10 * 1024 * 1024);
      if (invalidFiles.length > 0) {
        toast({
          title: 'File too large',
          description: 'Maximum file size is 10MB',
          variant: 'destructive',
        });
        return;
      }

      setFiles((prev) => [...prev, ...newFiles]);
    }
  };

  const handleUploadFiles = () => {
    if (files.length === 0) return;
    uploadAttachmentsMutation.mutate(files);
  };

  const handleSaveEdit = () => {
    if (!bug) {
      setIsEditing(false);
      return;
    }

    const updates: Record<string, unknown> = {};

    if (editedStatus && editedStatus !== bug.status) {
      updates.status = editedStatus;
    }
    if (editedPriority && editedPriority !== bug.priority) {
      updates.priority = editedPriority;
    }
    if (editedSeverity && editedSeverity !== bug.severity) {
      updates.severity = editedSeverity;
    }
    if (editedEnvironment) {
      const currentEnv =
        typeof bug.environment === 'string' ? bug.environment.trim() : '';
      const matchedEnv = pickOptionCaseInsensitive(
        environmentOptions,
        editedEnvironment.trim()
      );
      // Only update if the matched environment is different from current AND is a valid option
      // Add validation to ensure the value is safe
      if (
        matchedEnv !== currentEnv &&
        environmentOptions.includes(matchedEnv) &&
        typeof matchedEnv === 'string' &&
        matchedEnv.length > 0 &&
        matchedEnv.length < 50 &&
        /^[a-zA-Z0-9_\-\s]+$/.test(matchedEnv)
      ) {
        updates.environment = matchedEnv;
      }
    }
    if (
      editedAssigneeId !== undefined &&
      editedAssigneeId !== (bug.assignee?.id || '')
    ) {
      updates.assigneeId = editedAssigneeId || null;
    }

    // Always send service: backend requires it; fall back to current value
    const currentService =
      typeof bug.service === 'string' ? bug.service.trim() : '';
    const newService =
      serviceOptions.find(
        (opt) => opt.toLowerCase() === editedService.toLowerCase()
      ) || (editedService ? editedService.trim() : '');
    updates.service = newService || currentService;

    let originalCustomFields = {};
    try {
      if (typeof bug.customFields === 'string') {
        originalCustomFields = JSON.parse(bug.customFields);
      } else if (
        typeof bug.customFields === 'object' &&
        bug.customFields !== null
      ) {
        originalCustomFields = bug.customFields;
      }
    } catch {
      logger.error('Failed to parse original custom fields');
    }

    if (
      JSON.stringify(editedCustomFields) !==
      JSON.stringify(originalCustomFields)
    ) {
      updates.customFields = editedCustomFields;
    }

    if (Object.keys(updates).length > 0) {
      updateBugMutation.mutate(updates);
    } else {
      setIsEditing(false);
    }
  };

  const startEditing = () => {
    if (!bug) return;

    if (!hasPermission(user, 'edit', bug)) {
      toast({
        title: 'Permission Denied',
        description:
          'You do not have permission to edit this bug. You can only edit bugs that you created.',
        variant: 'destructive',
      });
      return;
    }

    const normalizedStatus = normalizeStatusValue(bug.status || '');
    const normalizedPriority = normalizePriorityValue(bug.priority || '');
    const normalizedSeverity = normalizeSeverityValue(bug.severity || '');

    const currentStatus =
      (normalizedStatus && statusOptions.includes(normalizedStatus)
        ? normalizedStatus
        : statusOptions[0]) || 'Open';

    const currentPriority =
      (normalizedPriority && priorityOptions.includes(normalizedPriority)
        ? normalizedPriority
        : priorityOptions[0]) || 'medium';

    const currentSeverity =
      (normalizedSeverity && severityOptions.includes(normalizedSeverity)
        ? normalizedSeverity
        : severityOptions[0]) || 'minor';

    setEditedStatus(currentStatus);
    setEditedPriority(currentPriority);
    setEditedSeverity(currentSeverity);
    setEditedAssigneeId(bug.assignee?.id || '');

    const bugService =
      typeof bug.service === 'string' ? bug.service.trim() : '';
    const matchedService =
      serviceOptions.find(
        (opt: string) => opt.toLowerCase() === bugService.toLowerCase()
      ) ||
      bugService ||
      serviceOptions[0] ||
      '';
    setEditedService(matchedService.trim());

    let customFields = {};
    try {
      if (typeof bug.customFields === 'string') {
        customFields = JSON.parse(bug.customFields);
      } else if (
        typeof bug.customFields === 'object' &&
        bug.customFields !== null
      ) {
        customFields = bug.customFields as Record<string, unknown>;
      }
    } catch {
      logger.error('Failed to parse custom fields');
    }
    setEditedCustomFields(customFields);
    setIsEditing(true);
  };

  const getInitials = (name?: string) => {
    if (!name) return '??';
    return name
      .split(' ')
      .map((n) => n[0])
      .join('')
      .toUpperCase();
  };

  // Loading state
  if (isBugLoading) {
    return (
      <div className="flex items-center justify-center h-96">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  // Error state
  if (bugError || !bug) {
    const errorMessage = bugError
      ? bugError instanceof Error
        ? bugError.message
        : 'Failed to load bug details'
      : 'Bug not found';

    return (
      <div className="max-w-2xl mx-auto mt-12">
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
        <div className="mt-4">
          <Button onClick={() => setLocation('/bugs')} variant="outline">
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to Bug List
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start gap-4">
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setLocation('/bugs')}
          className="self-start"
        >
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1 flex-wrap">
            <span className="font-mono text-sm text-muted-foreground">
              BUG-{bug ? getBugDisplayId(bug) : 'Loading...'}
            </span>
            <StatusBadge status={bug.status} />
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold break-words">
            {bug.title}
          </h1>
        </div>
        <div className="flex items-center gap-2 flex-wrap sm:flex-shrink-0">
          {!isEditing ? (
            <>
              {hasPermission(user, 'edit', bug) && (
                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={startEditing}
                      >
                        <Edit className="h-4 w-4 sm:mr-2" />
                        <span className="hidden sm:inline">Edit</span>
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>
                      <p>Edit bug details, status, priority, and assignment</p>
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              )}
              {hasPermission(user, 'delete', bug) && (
                <AlertDialog>
                  <TooltipProvider>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <AlertDialogTrigger asChild>
                          <Button variant="outline" size="sm">
                            <Trash2 className="h-4 w-4 sm:mr-2" />
                            <span className="hidden sm:inline">Delete</span>
                          </Button>
                        </AlertDialogTrigger>
                      </TooltipTrigger>
                      <TooltipContent>
                        <p>Permanently delete this bug report</p>
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Delete Bug?</AlertDialogTitle>
                      <AlertDialogDescription>
                        This action cannot be undone. This will permanently
                        delete the bug and all associated comments and
                        attachments.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancel</AlertDialogCancel>
                      <AlertDialogAction
                        onClick={() => deleteBugMutation.mutate()}
                        className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                      >
                        Delete
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              )}
            </>
          ) : (
            <>
              <Button
                onClick={handleSaveEdit}
                disabled={updateBugMutation.isPending}
                aria-label="Save changes to bug"
              >
                {updateBugMutation.isPending && (
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                )}
                Save Changes
              </Button>
              <Button
                variant="outline"
                onClick={() => setIsEditing(false)}
                aria-label="Cancel editing and discard changes"
              >
                Cancel
              </Button>
            </>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Main Content */}
        <div className="lg:col-span-2 space-y-6">
          {/* Description Card */}
          <Card>
            <CardHeader>
              <CardTitle>Description</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <p className="text-sm leading-relaxed whitespace-pre-wrap break-words">
                  {bug.description}
                </p>
              </div>

              {bug.stepsToReproduce && (
                <div>
                  <h4 className="text-sm font-semibold mb-2">
                    Steps to Reproduce
                  </h4>
                  <div className="text-sm text-muted-foreground whitespace-pre-wrap break-words">
                    {bug.stepsToReproduce}
                  </div>
                </div>
              )}

              {(bug.expectedBehavior || bug.actualBehavior) && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {bug.expectedBehavior && (
                    <div>
                      <h4 className="text-sm font-semibold mb-2">
                        Expected Behavior
                      </h4>
                      <p className="text-sm text-muted-foreground whitespace-pre-wrap break-words">
                        {bug.expectedBehavior}
                      </p>
                    </div>
                  )}
                  {bug.actualBehavior && (
                    <div>
                      <h4 className="text-sm font-semibold mb-2">
                        Actual Behavior
                      </h4>
                      <p className="text-sm text-muted-foreground whitespace-pre-wrap break-words">
                        {bug.actualBehavior}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Attachments Card */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Paperclip className="h-5 w-5" />
                Attachments ({attachments.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* External Links from Sheet Import */}
              {(() => {
                let customFields: Record<string, unknown> = {};
                try {
                  if (typeof bug.customFields === 'string') {
                    customFields = JSON.parse(bug.customFields);
                  } else if (
                    typeof bug.customFields === 'object' &&
                    bug.customFields !== null
                  ) {
                    customFields = bug.customFields as Record<string, unknown>;
                  }
                } catch {
                  // ignore parse errors
                }
                const attachmentLinks = customFields.attachmentLinks;
                if (
                  !attachmentLinks ||
                  !Array.isArray(attachmentLinks) ||
                  attachmentLinks.length === 0
                ) {
                  return null;
                }
                return (
                  <div className="space-y-3">
                    <h4 className="text-sm font-semibold flex items-center gap-2">
                      <Link2 className="h-4 w-4" />
                      Attachment Link
                    </h4>
                    <div className="grid grid-cols-1 gap-2">
                      {attachmentLinks.map((link: string, index: number) => {
                        const isValidUrl =
                          typeof link === 'string' &&
                          (link.startsWith('http://') ||
                            link.startsWith('https://'));
                        return (
                          <div
                            key={index}
                            className="flex items-center gap-2 p-3 bg-muted rounded-lg hover:bg-muted/80 transition-colors group"
                          >
                            <Link2 className="h-4 w-4 text-muted-foreground shrink-0" />
                            <div className="flex-1 min-w-0">
                              {isValidUrl ? (
                                <a
                                  href={link}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-sm text-primary hover:underline font-medium break-all line-clamp-2"
                                  title={link}
                                >
                                  {link}
                                </a>
                              ) : (
                                <span
                                  className="text-sm text-muted-foreground break-all line-clamp-2"
                                  title={link}
                                >
                                  {link}
                                </span>
                              )}
                            </div>
                            {isValidUrl && (
                              <TooltipProvider>
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      className="h-8 w-8 shrink-0"
                                      onClick={() => {
                                        window.open(
                                          link,
                                          '_blank',
                                          'noopener,noreferrer'
                                        );
                                      }}
                                      aria-label="Open link in new tab"
                                    >
                                      <ExternalLink className="h-4 w-4" />
                                    </Button>
                                  </TooltipTrigger>
                                  <TooltipContent>
                                    <p>Open in new tab</p>
                                  </TooltipContent>
                                </Tooltip>
                              </TooltipProvider>
                            )}
                          </div>
                        );
                      })}
                    </div>
                    <Separator className="my-4" />
                  </div>
                );
              })()}

              {/* File Attachments */}
              {attachments.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {attachments.map((attachment: any) => (
                    <div
                      key={attachment.id}
                      className="flex items-center justify-between p-3 bg-muted rounded-lg hover:bg-muted/80 transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <Paperclip className="h-4 w-4 text-muted-foreground flex-shrink-0" />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium truncate">
                            {attachment.fileName}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {(attachment.fileSize / 1024).toFixed(1)} KB
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 flex-shrink-0">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            const downloadUrl = `/uploads/${attachment.filePath}`;

                            const link = document.createElement('a');
                            link.href = downloadUrl;
                            link.download = attachment.fileName;

                            document.body.appendChild(link);
                            link.click();

                            document.body.removeChild(link);
                          }}
                        >
                          <Download className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            deleteAttachmentMutation.mutate(attachment.id)
                          }
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Upload new files */}
              <div className="space-y-3">
                <Separator />
                <div className="space-y-2">
                  <Input
                    type="file"
                    multiple
                    accept=".png,.jpg,.jpeg,.pdf,.txt,.log,.csv,.xlsx,.xls,.doc,.docx,.mp4,.mov,.avi,.webm"
                    onChange={handleFileChange}
                  />
                  {files.length > 0 && (
                    <div className="space-y-2">
                      {files.map((file, index) => (
                        <div
                          key={index}
                          className="flex items-center justify-between p-2 bg-muted rounded"
                        >
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            <Upload className="h-4 w-4 text-muted-foreground" />
                            <span className="text-sm truncate">
                              {file.name}
                            </span>
                          </div>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() =>
                              setFiles(files.filter((_, i) => i !== index))
                            }
                          >
                            <X className="h-4 w-4" />
                          </Button>
                        </div>
                      ))}
                      <Button
                        onClick={handleUploadFiles}
                        disabled={uploadAttachmentsMutation.isPending}
                        size="sm"
                      >
                        {uploadAttachmentsMutation.isPending && (
                          <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                        )}
                        Upload Files
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Comments & Activity Card */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MessageSquare className="h-5 w-5" />
                Comments & Activity
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              {isCommentsLoading || isActivityLoading ? (
                <div className="flex justify-center py-8">
                  <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                </div>
              ) : (
                <>
                  {[...comments, ...activities]
                    .sort((a, b) => {
                      const aDate = parseAPIDate(a.createdAt)?.getTime() || 0;
                      const bDate = parseAPIDate(b.createdAt)?.getTime() || 0;
                      return aDate - bDate;
                    })
                    .map((item, index, arr) => {
                      const isComment = 'content' in item;

                      return (
                        <div key={item.id}>
                          {isComment ? (
                            <CommentItem
                              comment={{
                                ...item,
                                bugId: bugId!,
                              }}
                              currentUserId={user?.sub}
                              onCommentUpdated={() => {
                                queryClient.invalidateQueries({
                                  queryKey: ['comments', bugId],
                                });
                                queryClient.invalidateQueries({
                                  queryKey: ['activity', bugId],
                                });
                              }}
                            />
                          ) : (
                            <div className="flex items-start gap-3">
                              <GitBranch className="h-5 w-5 text-muted-foreground mt-1" />
                              <div className="flex-1">
                                <p className="text-sm text-muted-foreground">
                                  <span className="font-medium text-foreground">
                                    {item.user?.name || 'Unknown'}
                                  </span>{' '}
                                  {item.action === 'status_changed' && (
                                    <>
                                      changed status dev from{' '}
                                      <strong>{item.oldValue || 'none'}</strong>
                                      {' → '}
                                      <strong>{item.newValue}</strong>
                                    </>
                                  )}
                                  {item.action === 'status_qa_changed' && (
                                    <>
                                      changed status QA from{' '}
                                      <strong>{item.oldValue || 'none'}</strong>
                                      {' → '}
                                      <strong>{item.newValue}</strong>
                                    </>
                                  )}
                                  {item.action === 'priority_changed' && (
                                    <>
                                      changed priority from{' '}
                                      <strong>{item.oldValue || 'none'}</strong>
                                      {' → '}
                                      <strong>{item.newValue}</strong>
                                    </>
                                  )}
                                  {item.action === 'severity_changed' && (
                                    <>
                                      changed severity from{' '}
                                      <strong>{item.oldValue || 'none'}</strong>
                                      {' → '}
                                      <strong>{item.newValue}</strong>
                                    </>
                                  )}
                                  {item.action === 'environment_changed' && (
                                    <>
                                      changed environment from{' '}
                                      <strong>{item.oldValue || 'none'}</strong>
                                      {' → '}
                                      <strong>{item.newValue}</strong>
                                    </>
                                  )}
                                  {item.action === 'project_changed' && (
                                    <>
                                      changed project from{' '}
                                      <strong>{item.oldValue || 'none'}</strong>
                                      {' → '}
                                      <strong>{item.newValue}</strong>
                                    </>
                                  )}
                                  {item.action === 'service_changed' && (
                                    <>
                                      changed service from{' '}
                                      <strong>{item.oldValue || 'none'}</strong>
                                      {' → '}
                                      <strong>{item.newValue}</strong>
                                    </>
                                  )}
                                  {item.action === 'custom_field_changed' && (
                                    <>
                                      changed{' '}
                                      <strong>
                                        {customParameters.find(
                                          (p: any) => p.field === item.field
                                        )?.fieldLabel || item.field}
                                      </strong>{' '}
                                      from{' '}
                                      <strong>{item.oldValue || 'none'}</strong>
                                      {' → '}
                                      <strong>{item.newValue}</strong>
                                    </>
                                  )}
                                  {item.action === 'assigned' && (
                                    <>assigned this bug</>
                                  )}
                                  {item.action === 'unassigned' && (
                                    <>removed assignee</>
                                  )}
                                  {item.action === 'created' && (
                                    <>created this bug</>
                                  )}
                                </p>
                                <p className="text-xs text-muted-foreground mt-0.5">
                                  {formatDistanceFromNow(item.createdAt)}
                                </p>
                              </div>
                            </div>
                          )}
                          {index < arr.length - 1 && (
                            <Separator className="mt-6" />
                          )}
                        </div>
                      );
                    })}

                  {comments.length === 0 && activities.length === 0 && (
                    <p className="text-center text-sm text-muted-foreground py-8">
                      No comments or activity yet.
                    </p>
                  )}
                </>
              )}

              <Separator />

              {/* Add Comment Form */}
              <div className="space-y-3">
                <Textarea
                  placeholder="Add a comment... (Markdown supported)"
                  value={newComment}
                  onChange={(e) => setNewComment(e.target.value)}
                  rows={4}
                />
                <div className="flex justify-end">
                  <Button
                    onClick={handleAddComment}
                    disabled={
                      !newComment.trim() || addCommentMutation.isPending
                    }
                  >
                    {addCommentMutation.isPending && (
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    )}
                    Add Comment
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Sidebar */}
        <div className="space-y-4">
          {/* Details Card */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Details</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-3">
                {/* Priority */}
                <div>
                  <div className="text-xs font-medium text-muted-foreground mb-1">
                    Priority
                  </div>
                  {isEditing ? (
                    <Select
                      value={editedPriority || 'medium'}
                      onValueChange={setEditedPriority}
                    >
                      <SelectTrigger className="h-8">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {priorityOptions.map((priority) =>
                          priority ? (
                            <SelectItem key={priority} value={priority}>
                              {priority.charAt(0).toUpperCase() +
                                priority.slice(1)}
                            </SelectItem>
                          ) : null
                        )}
                      </SelectContent>
                    </Select>
                  ) : (
                    <PriorityBadge priority={bug.priority} showIcon />
                  )}
                </div>

                {/* Severity */}
                <div>
                  <div className="text-xs font-medium text-muted-foreground mb-1">
                    Severity
                  </div>
                  {isEditing ? (
                    <Select
                      value={editedSeverity || 'unset'}
                      onValueChange={setEditedSeverity}
                    >
                      <SelectTrigger className="h-8">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {severityOptions.map((severity) =>
                          severity ? (
                            <SelectItem key={severity} value={severity}>
                              {severity.charAt(0).toUpperCase() +
                                severity.slice(1)}
                            </SelectItem>
                          ) : null
                        )}
                      </SelectContent>
                    </Select>
                  ) : (
                    <SeverityBadge severity={bug.severity} />
                  )}
                </div>

                {/* Status */}
                <div>
                  <div className="text-xs font-medium text-muted-foreground mb-1">
                    Status Dev
                  </div>
                  {isEditing ? (
                    <Select
                      value={editedStatus || 'new'}
                      onValueChange={setEditedStatus}
                    >
                      <SelectTrigger className="h-8">
                        <SelectValue placeholder="Select status" />
                      </SelectTrigger>
                      <SelectContent>
                        {statusOptions.filter(Boolean).map((status) => (
                          <SelectItem key={status!} value={status!}>
                            {status!
                              .split('_')
                              .map(
                                (word) =>
                                  word.charAt(0).toUpperCase() + word.slice(1)
                              )
                              .join(' ')}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <StatusBadge status={bug.status} />
                  )}
                </div>

                <Separator />

                {/* Assignee */}
                <div>
                  <div className="text-xs font-medium text-muted-foreground mb-2 flex items-center gap-1">
                    <User className="h-3 w-3" />
                    Assignee
                  </div>
                  {isEditing ? (
                    <Select
                      value={editedAssigneeId || 'unassigned'}
                      onValueChange={(value) =>
                        setEditedAssigneeId(value === 'unassigned' ? '' : value)
                      }
                    >
                      <SelectTrigger className="h-8">
                        <SelectValue placeholder="Unassigned" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="unassigned">Unassigned</SelectItem>
                        {users.map((user) => (
                          <SelectItem key={user.id} value={user.id}>
                            {user.fullName || user.username} -{' '}
                            {user.role?.toUpperCase()}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : bug.assignee ? (
                    <div className="flex items-center gap-2 min-w-0">
                      <Avatar className="h-6 w-6 shrink-0">
                        <AvatarFallback className="text-xs">
                          {getInitials(bug.assignee.name)}
                        </AvatarFallback>
                      </Avatar>
                      <span className="text-sm truncate">
                        {bug.assignee.name}
                      </span>
                    </div>
                  ) : (
                    <span className="text-sm text-muted-foreground">
                      Unassigned
                    </span>
                  )}
                </div>

                {/* Reporter */}
                <div>
                  <div className="text-xs font-medium text-muted-foreground mb-2 flex items-center gap-1">
                    <User className="h-3 w-3" />
                    Reporter
                  </div>
                  {bug.reporter ? (
                    <div className="flex items-center gap-2 min-w-0">
                      <Avatar className="h-6 w-6 shrink-0">
                        <AvatarFallback className="text-xs">
                          {getInitials(bug.reporter.name)}
                        </AvatarFallback>
                      </Avatar>
                      <span className="text-sm truncate">
                        {bug.reporter.name}
                      </span>
                    </div>
                  ) : (
                    <span className="text-sm text-muted-foreground">
                      Unknown
                    </span>
                  )}
                </div>

                <Separator />

                {/* Timestamps */}
                <div>
                  <div className="text-xs font-medium text-muted-foreground mb-2 flex items-center gap-1">
                    <Calendar className="h-3 w-3" />
                    Created
                  </div>
                  <span className="text-sm">
                    {formatDateTime(bug.createdAt, 'MMM d, yyyy HH:mm')}
                  </span>
                </div>

                <div>
                  <div className="text-xs font-medium text-muted-foreground mb-2 flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    Last Updated
                  </div>
                  <span className="text-sm">
                    {formatDistanceFromNow(bug.updatedAt)}
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Custom Fields Card */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Additional Info</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div>
                <div className="text-xs font-medium text-muted-foreground mb-1">
                  Environment
                </div>
                {isEditing ? (
                  <Select
                    value={editedEnvironment}
                    onValueChange={(value) => {
                      // Only allow valid environment values
                      if (environmentOptions.includes(value)) {
                        setEditedEnvironment(value);
                      }
                    }}
                    disabled={environmentOptions.length === 0}
                  >
                    <SelectTrigger className="h-8">
                      <SelectValue placeholder="Select environment" />
                    </SelectTrigger>
                    <SelectContent>
                      {environmentOptions.length === 0 ? (
                        <SelectItem value="__no-environment" disabled>
                          No environments available
                        </SelectItem>
                      ) : (
                        environmentOptions.map((option) => (
                          <SelectItem key={option} value={option}>
                            {option}
                          </SelectItem>
                        ))
                      )}
                    </SelectContent>
                  </Select>
                ) : bug.environment ? (
                  <Badge variant="outline" className="capitalize">
                    {formatEnvironmentLabel(bug.environment)}
                  </Badge>
                ) : (
                  <span className="text-sm text-muted-foreground">Not set</span>
                )}
              </div>
              {bug.projectName && (
                <div>
                  <div className="text-xs font-medium text-muted-foreground mb-1">
                    Project
                  </div>
                  <span className="text-sm break-words">{bug.projectName}</span>
                </div>
              )}
              <div>
                <div className="text-xs font-medium text-muted-foreground mb-1">
                  Service
                </div>
                {isEditing ? (
                  <Select
                    value={
                      serviceOptions.length === 0
                        ? editedService || ''
                        : editedService
                    }
                    onValueChange={setEditedService}
                    disabled={serviceOptions.length === 0}
                  >
                    <SelectTrigger className="h-8">
                      <SelectValue placeholder="Select service" />
                    </SelectTrigger>
                    <SelectContent>
                      {serviceOptions.length === 0 ? (
                        <>
                          {editedService && (
                            <SelectItem value={editedService} disabled>
                              {`${editedService} (locked)`}
                            </SelectItem>
                          )}
                          <SelectItem value="__no-service" disabled>
                            No services available
                          </SelectItem>
                        </>
                      ) : (
                        <>
                          {!serviceOptions.includes(editedService) &&
                            editedService && (
                              <SelectItem value={editedService} disabled>
                                {`${editedService} (deprecated)`}
                              </SelectItem>
                            )}
                          {serviceOptions.map((option) => (
                            <SelectItem key={option} value={option}>
                              {option}
                            </SelectItem>
                          ))}
                        </>
                      )}
                    </SelectContent>
                  </Select>
                ) : bug.service ? (
                  <Badge variant="outline">
                    {getParameterDisplayValue(bug.service, serviceOptions)}
                  </Badge>
                ) : (
                  <span className="text-sm text-muted-foreground">Not set</span>
                )}
              </div>

              {/* Dynamic Custom Fields */}
              {customParameters.length > 0 && (
                <>
                  {(bug.environment || bug.projectName || bug.service) && (
                    <Separator />
                  )}
                  {customParameters.map((param: any) => {
                    // eslint-disable-next-line @typescript-eslint/no-explicit-any
                    let customFields: Record<string, any> = {};
                    try {
                      if (bug && typeof bug.customFields === 'string') {
                        customFields = JSON.parse(bug.customFields);
                      } else if (
                        bug &&
                        typeof bug.customFields === 'object' &&
                        bug.customFields !== null &&
                        !Array.isArray(bug.customFields)
                      ) {
                        customFields = bug.customFields as Record<
                          string,
                          unknown
                        >;
                      }
                    } catch (e) {
                      logger.error('Failed to parse custom fields', e);
                    }

                    const value = isEditing
                      ? editedCustomFields[param.field]
                      : customFields[param.field];

                    if (!isEditing && !value) return null;

                    return (
                      <div key={param.field}>
                        <div className="text-xs font-medium text-muted-foreground mb-1">
                          {param.fieldLabel}
                        </div>
                        {isEditing ? (
                          <>
                            {param.type === 'select' && (
                              <Select
                                value={value || ''}
                                onValueChange={(val) =>
                                  setEditedCustomFields((prev) => ({
                                    ...prev,
                                    [param.field]: val,
                                  }))
                                }
                              >
                                <SelectTrigger className="h-8">
                                  <SelectValue
                                    placeholder={`Select ${param.fieldLabel}`}
                                  />
                                </SelectTrigger>
                                <SelectContent>
                                  {safeMapOptions(param.options).map(
                                    (option: string) => (
                                      <SelectItem key={option} value={option}>
                                        {option}
                                      </SelectItem>
                                    )
                                  )}
                                </SelectContent>
                              </Select>
                            )}
                            {param.type === 'text' && (
                              <Input
                                value={value || ''}
                                onChange={(e) =>
                                  setEditedCustomFields((prev) => ({
                                    ...prev,
                                    [param.field]: e.target.value,
                                  }))
                                }
                                placeholder={param.placeholder}
                                className="h-8"
                              />
                            )}
                            {param.type === 'textarea' && (
                              <Textarea
                                value={value || ''}
                                onChange={(e) =>
                                  setEditedCustomFields((prev) => ({
                                    ...prev,
                                    [param.field]: e.target.value,
                                  }))
                                }
                                placeholder={param.placeholder}
                                rows={2}
                              />
                            )}
                            {param.type === 'number' && (
                              <div className="space-y-1">
                                <Input
                                  type="number"
                                  value={value ?? ''}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setEditedCustomFields((prev) => ({
                                      ...prev,
                                      [param.field]:
                                        val === '' ? null : Number(val),
                                    }));
                                  }}
                                  placeholder={param.placeholder}
                                  min={param.minValue ?? undefined}
                                  max={param.maxValue ?? undefined}
                                  className="h-8"
                                />
                                {(param.minValue !== null ||
                                  param.maxValue !== null) && (
                                  <p className="text-xs text-muted-foreground">
                                    {param.minValue !== null &&
                                    param.maxValue !== null
                                      ? `Range: ${param.minValue} - ${param.maxValue}`
                                      : param.minValue !== null
                                        ? `Min: ${param.minValue}`
                                        : `Max: ${param.maxValue}`}
                                  </p>
                                )}
                              </div>
                            )}
                            {param.type === 'date' && (
                              <div className="space-y-1">
                                <Input
                                  type="date"
                                  value={value || ''}
                                  onChange={(e) =>
                                    setEditedCustomFields((prev) => ({
                                      ...prev,
                                      [param.field]: e.target.value,
                                    }))
                                  }
                                  min={
                                    param.minValue
                                      ? safeDateToISO(param.minValue)?.split(
                                          'T'
                                        )[0]
                                      : undefined
                                  }
                                  max={
                                    param.maxValue
                                      ? safeDateToISO(param.maxValue)?.split(
                                          'T'
                                        )[0]
                                      : undefined
                                  }
                                  className="h-8"
                                />
                                {(param.minValue != null ||
                                  param.maxValue != null) && (
                                  <p className="text-xs text-muted-foreground">
                                    {param.minValue != null &&
                                    param.maxValue != null
                                      ? `Valid: ${safeFormatDate(
                                          param.minValue * 1000
                                        )} - ${safeFormatDate(
                                          param.maxValue * 1000
                                        )}`
                                      : param.minValue != null
                                        ? `Earliest: ${safeFormatDate(
                                            param.minValue * 1000
                                          )}`
                                        : `Latest: ${
                                            param.maxValue
                                              ? safeFormatDate(
                                                  param.maxValue * 1000
                                                )
                                              : 'N/A'
                                          }`}
                                  </p>
                                )}
                              </div>
                            )}
                            {param.type === 'datetime' && (
                              <div className="space-y-1">
                                <Input
                                  type="datetime-local"
                                  value={value || ''}
                                  onChange={(e) =>
                                    setEditedCustomFields((prev) => ({
                                      ...prev,
                                      [param.field]: e.target.value,
                                    }))
                                  }
                                  min={
                                    param.minValue != null
                                      ? safeDateToISO(param.minValue)?.slice(
                                          0,
                                          16
                                        )
                                      : undefined
                                  }
                                  max={
                                    param.maxValue != null
                                      ? safeDateToISO(param.maxValue)?.slice(
                                          0,
                                          16
                                        )
                                      : undefined
                                  }
                                  className="h-8"
                                />
                                {(param.minValue != null ||
                                  param.maxValue != null) && (
                                  <p className="text-xs text-muted-foreground">
                                    {param.minValue != null &&
                                    param.maxValue != null
                                      ? `Valid: ${safeFormatDateTime(
                                          param.minValue * 1000
                                        )} - ${safeFormatDateTime(
                                          param.maxValue * 1000
                                        )}`
                                      : param.minValue != null
                                        ? `Earliest: ${safeFormatDateTime(
                                            param.minValue * 1000
                                          )}`
                                        : `Latest: ${safeFormatDateTime(
                                            param.maxValue * 1000
                                          )}`}
                                  </p>
                                )}
                              </div>
                            )}
                            {param.type === 'multiselect' && (
                              <div className="space-y-1">
                                {safeMapOptions(param.options).map(
                                  (option: string) => (
                                    <label
                                      key={option}
                                      className="flex items-center gap-2 text-sm"
                                    >
                                      <input
                                        type="checkbox"
                                        checked={(value || []).includes(option)}
                                        onChange={(e) => {
                                          const currentValues = value || [];
                                          const newValues = e.target.checked
                                            ? [...currentValues, option]
                                            : currentValues.filter(
                                                (v: string) => v !== option
                                              );
                                          setEditedCustomFields((prev) => ({
                                            ...prev,
                                            [param.field]: newValues,
                                          }));
                                        }}
                                        className="rounded"
                                      />
                                      {option}
                                    </label>
                                  )
                                )}
                              </div>
                            )}
                          </>
                        ) : (
                          <>
                            {param.type === 'multiselect' &&
                            Array.isArray(value) ? (
                              <div className="flex flex-wrap gap-1">
                                {value.map((v: string) => (
                                  <Badge
                                    key={v}
                                    variant="outline"
                                    className="text-xs"
                                  >
                                    {v}
                                  </Badge>
                                ))}
                              </div>
                            ) : param.type === 'select' ? (
                              <Badge variant="outline" className="capitalize">
                                {value}
                              </Badge>
                            ) : param.type === 'number' ? (
                              <div className="space-y-1">
                                <span className="text-sm font-medium">
                                  {value ?? 'N/A'}
                                </span>
                                {(param.minValue != null ||
                                  param.maxValue != null) && (
                                  <p className="text-xs text-muted-foreground">
                                    {param.minValue != null &&
                                    param.maxValue != null
                                      ? `(Range: ${param.minValue} - ${param.maxValue})`
                                      : param.minValue != null
                                        ? `(Min: ${param.minValue})`
                                        : `(Max: ${param.maxValue})`}
                                  </p>
                                )}
                              </div>
                            ) : param.type === 'date' ? (
                              <div className="space-y-1">
                                <span className="text-sm font-medium">
                                  {value ? safeFormatDate(value) : 'N/A'}
                                </span>
                                {(param.minValue != null ||
                                  param.maxValue != null) && (
                                  <p className="text-xs text-muted-foreground">
                                    {param.minValue != null &&
                                    param.maxValue != null
                                      ? `(Valid: ${safeFormatDate(
                                          param.minValue * 1000
                                        )} - ${safeFormatDate(
                                          param.maxValue * 1000
                                        )})`
                                      : param.minValue != null
                                        ? `(Earliest: ${safeFormatDate(
                                            param.minValue * 1000
                                          )})`
                                        : `(Latest: ${safeFormatDate(
                                            param.maxValue * 1000
                                          )})`}
                                  </p>
                                )}
                              </div>
                            ) : param.type === 'datetime' ? (
                              <div className="space-y-1">
                                <span className="text-sm font-medium">
                                  {value ? safeFormatDateTime(value) : 'N/A'}
                                </span>
                                {(param.minValue != null ||
                                  param.maxValue != null) && (
                                  <p className="text-xs text-muted-foreground">
                                    {param.minValue != null &&
                                    param.maxValue != null
                                      ? `(Valid: ${safeFormatDateTime(
                                          param.minValue * 1000
                                        )} - ${safeFormatDateTime(
                                          param.maxValue * 1000
                                        )})`
                                      : param.minValue != null
                                        ? `(Earliest: ${safeFormatDateTime(
                                            param.minValue * 1000
                                          )})`
                                        : `(Latest: ${safeFormatDateTime(
                                            param.maxValue * 1000
                                          )})`}
                                  </p>
                                )}
                              </div>
                            ) : (
                              (() => {
                                if (typeof value === 'string') {
                                  const trimmed = value.trim();
                                  if (!trimmed) {
                                    return (
                                      <span className="text-sm text-muted-foreground">
                                        N/A
                                      </span>
                                    );
                                  }

                                  if (isLikelyUrl(trimmed)) {
                                    const safeUrl = toSafeUrl(trimmed);
                                    return (
                                      <a
                                        href={safeUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="text-sm text-primary break-words break-all inline-flex max-w-full hover:underline"
                                        title={trimmed}
                                      >
                                        {trimmed}
                                      </a>
                                    );
                                  }

                                  return (
                                    <span className="text-sm break-words">
                                      {trimmed}
                                    </span>
                                  );
                                }

                                if (value === null || value === undefined) {
                                  return (
                                    <span className="text-sm text-muted-foreground">
                                      N/A
                                    </span>
                                  );
                                }

                                return (
                                  <span className="text-sm break-words">
                                    {String(value)}
                                  </span>
                                );
                              })()
                            )}
                          </>
                        )}
                      </div>
                    );
                  })}
                </>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

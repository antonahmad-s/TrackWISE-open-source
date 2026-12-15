import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useToast } from '@/hooks/use-toast';
import { api, type CreateBugData } from '@/lib/api';
import { logger } from '@/lib/logger';
import type { CreateBugFormData } from '@/types/bug';

interface BugFormOptions {
  priority: string[];
  severity: string[];
  environment: string[];
  projectName: string[];
  service: string[];
  serviceType: string[];
  browser: string[];
}

interface SubmissionOptions {
  files: File[];
  onSuccess?: (bugId: string) => void;
}

// Standard fields that should be at the root of the payload
const STANDARD_FIELDS = [
  'title',
  'description',
  'stepsToReproduce',
  'expectedBehavior',
  'actualBehavior',
  'priority',
  'severity',
  'environment',
  'projectName',
  'service',
  'assigneeId',
  'browser',
  'version',
  'tags',
  'status',
];

// PATCH: Return null (not empty string) if field is empty
const normalizeField = (
  value: string | undefined | null,
  options: string[]
): string | null => {
  if (!value || value.trim() === '') return null;
  const trimmedValue = value.trim();
  if (options.length === 0) return trimmedValue;
  const matched = options.find(
    (opt) => opt.toLowerCase() === trimmedValue.toLowerCase()
  );
  return matched || trimmedValue;
};

export function useBugFormSubmission({ files, onSuccess }: SubmissionOptions) {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      formData,
      options,
    }: {
      formData: CreateBugFormData & Record<string, unknown>;
      options: BugFormOptions;
    }) => {
      // 1. Extract standard fields
      const payload: Record<string, unknown> = {};

      STANDARD_FIELDS.forEach((field) => {
        if (field in formData) {
          payload[field] = formData[field as keyof CreateBugFormData];
        }
      });

      // 2. Handle specific normalizations for standard fields
      payload.service = normalizeField(formData.service, options.service);
      payload.priority = normalizeField(formData.priority, options.priority);
      payload.severity = normalizeField(formData.severity, options.severity);
      payload.environment =
        normalizeField(formData.environment, options.environment) ?? '';
      payload.projectName =
        normalizeField(formData.projectName, options.projectName) ?? '';
      payload.assigneeId = formData.assigneeId ?? undefined;

      // NOTE: reporterId is NOT sent from frontend
      // The backend automatically adds it from req.user.id (authenticated user)
      // Sending it here causes validation errors because insertBugSchema omits it

      // 3. Handle Custom Fields
      // Backend expects custom fields in customFields object
      const customFields: Record<string, unknown> = {};
      Object.keys(formData).forEach((key) => {
        if (!STANDARD_FIELDS.includes(key)) {
          const value = formData[key as keyof CreateBugFormData];
          // Include all custom fields, even if empty
          if (value !== undefined) {
            customFields[key] = value;
          }
        }
      });

      // Add customFields to payload if there are any custom fields
      if (Object.keys(customFields).length > 0) {
        payload.customFields = customFields;
      }

      // Remove undefined values
      const cleanedPayload = Object.fromEntries(
        Object.entries(payload).filter(([, value]) => value !== undefined)
      );

      // API call
      return api.createBug(cleanedPayload as unknown as CreateBugData);
    },
    onSuccess: async (response) => {
      const bugId = response.data?.id;
      toast({
        title: 'Success',
        description: 'Bug report created successfully.',
      });

      // Upload files if any & show toast
      if (files.length > 0 && bugId) {
        try {
          await api.uploadAttachments(bugId, files);
          toast({
            title: 'Files uploaded',
            description: `${files.length} file(s) attached successfully.`,
          });
        } catch (uploadError) {
          logger.error('File upload failed:', uploadError);
          toast({
            title: 'Partial Success',
            description: 'Bug created but some files failed to upload.',
            variant: 'destructive',
          });
        }
      }

      // Invalidate related queries
      await queryClient.invalidateQueries({ queryKey: ['bugs'] });

      if (bugId) {
        onSuccess?.(bugId);
      }
    },
    onError: (error: {
      message: string;
      response?: {
        data?: {
          message?: string;
          errors?: Array<{ field: string; message: string }>;
        };
      };
    }) => {
      const errorMessage =
        error.response?.data?.message ||
        error.message ||
        'Failed to create bug report.';
      const validationErrors = error.response?.data?.errors;

      toast({
        title: 'Error',
        description: validationErrors
          ? `Validation failed: ${validationErrors
              .map((e) => `${e.field}: ${e.message}`)
              .join(', ')}`
          : errorMessage,
        variant: 'destructive',
      });

      // For debugging
      logger.error('Bug creation failed:', {
        error,
        validationErrors,
      });
    },
  });
}

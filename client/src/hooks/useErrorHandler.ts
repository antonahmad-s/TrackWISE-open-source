import { useCallback } from 'react';
import { useToast } from '@/hooks/use-toast';

export interface AppError {
  message: string;
  code?: string;
  statusCode?: number;
  details?: any;
  timestamp: Date;
}

export interface ErrorHandlerOptions {
  showToast?: boolean;
  logError?: boolean;
  fallbackMessage?: string;
  context?: string;
}

export function useErrorHandler() {
  const { toast } = useToast();

  const handleError = useCallback(
    (error: unknown, options: ErrorHandlerOptions = {}): AppError => {
      const {
        showToast = true,
        logError = true,
        fallbackMessage = 'An unexpected error occurred',
        context = 'Unknown',
      } = options;

      // Normalize error to AppError format
      let appError: AppError;

      if (error instanceof Error) {
        appError = {
          message: error.message,
          code: (error as any).code,
          statusCode: (error as any).statusCode,
          details: (error as any).details,
          timestamp: new Date(),
        };
      } else if (typeof error === 'string') {
        appError = {
          message: error,
          timestamp: new Date(),
        };
      } else if (error && typeof error === 'object' && 'message' in error) {
        appError = {
          message: (error as any).message,
          code: (error as any).code,
          statusCode: (error as any).statusCode,
          details: (error as any).details,
          timestamp: new Date(),
        };
      } else {
        appError = {
          message: fallbackMessage,
          details: error,
          timestamp: new Date(),
        };
      }

      // Log error if requested
      if (logError) {
        console.error(`[${context}] Error:`, {
          message: appError.message,
          code: appError.code,
          statusCode: appError.statusCode,
          details: appError.details,
          stack: error instanceof Error ? error.stack : undefined,
          timestamp: appError.timestamp,
        });
      }

      // Show toast notification if requested
      if (showToast) {
        const toastVariant =
          appError.statusCode && appError.statusCode >= 500
            ? 'destructive'
            : 'default';

        toast({
          title: getErrorTitle(appError),
          description: appError.message,
          variant: toastVariant,
        });
      }

      return appError;
    },
    [toast]
  );

  const handleNetworkError = useCallback(
    (error: unknown, context: string = 'Network') => {
      // Handle specific network errors
      if (error instanceof Error) {
        if (error.message.includes('fetch')) {
          return handleError(
            'Network connection failed. Please check your internet connection.',
            {
              context,
              showToast: true,
              logError: true,
            }
          );
        }
        if (error.message.includes('timeout')) {
          return handleError('Request timed out. Please try again.', {
            context,
            showToast: true,
            logError: true,
          });
        }
      }

      return handleError(error, { context, showToast: true, logError: true });
    },
    [handleError]
  );

  const handleFormError = useCallback(
    (error: unknown, formContext: string = 'Form') => {
      return handleError(error, {
        context: formContext,
        showToast: true,
        logError: true,
        fallbackMessage:
          'Form submission failed. Please check your input and try again.',
      });
    },
    [handleError]
  );

  return {
    handleError,
    handleNetworkError,
    handleFormError,
  };
}

function getErrorTitle(error: AppError): string {
  if (error.statusCode) {
    if (error.statusCode >= 500) return 'Server Error';
    if (error.statusCode >= 400) return 'Request Error';
    if (error.statusCode >= 300) return 'Redirection Error';
  }

  if (error.code) {
    switch (error.code) {
      case 'NETWORK_ERROR':
        return 'Connection Error';
      case 'VALIDATION_ERROR':
        return 'Validation Error';
      case 'AUTHENTICATION_ERROR':
        return 'Authentication Error';
      case 'AUTHORIZATION_ERROR':
        return 'Permission Error';
      case 'NOT_FOUND':
        return 'Not Found';
      default:
        return 'Error';
    }
  }

  return 'Error';
}

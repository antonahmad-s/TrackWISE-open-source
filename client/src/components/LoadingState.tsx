import React from 'react';
import { Loader2, AlertCircle, CheckCircle } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface LoadingStateProps {
  state: 'idle' | 'loading' | 'success' | 'error';
  message?: string;
  error?: string | Error;
  onRetry?: () => void;
  className?: string;
  size?: 'sm' | 'md' | 'lg';
  showIcon?: boolean;
}

export function LoadingState({
  state,
  message,
  error,
  onRetry,
  className,
  size = 'md',
  showIcon = true,
}: LoadingStateProps) {
  const getSizeClasses = () => {
    switch (size) {
      case 'sm':
        return 'h-4 w-4';
      case 'lg':
        return 'h-8 w-8';
      default:
        return 'h-6 w-6';
    }
  };

  const getMessage = () => {
    if (message) return message;

    switch (state) {
      case 'loading':
        return 'Loading...';
      case 'success':
        return 'Success!';
      case 'error':
        return 'Something went wrong';
      default:
        return '';
    }
  };

  const renderContent = () => {
    switch (state) {
      case 'loading':
        return (
          <div className="flex items-center gap-2">
            {showIcon && (
              <Loader2 className={cn('animate-spin', getSizeClasses())} />
            )}
            <span>{getMessage()}</span>
          </div>
        );

      case 'success':
        return (
          <div className="flex items-center gap-2 text-green-600">
            {showIcon && <CheckCircle className={getSizeClasses()} />}
            <span>{getMessage()}</span>
          </div>
        );

      case 'error':
        const errorMessage =
          error instanceof Error ? error.message : error || getMessage();
        return (
          <Alert variant="destructive" className={className}>
            {showIcon && <AlertCircle className="h-4 w-4" />}
            <AlertDescription className="flex items-center justify-between">
              <span>{errorMessage}</span>
              {onRetry && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={onRetry}
                  className="ml-2"
                >
                  Try Again
                </Button>
              )}
            </AlertDescription>
          </Alert>
        );

      default:
        return null;
    }
  };

  if (state === 'error') {
    return renderContent();
  }

  return (
    <div className={cn('flex items-center justify-center', className)}>
      {renderContent()}
    </div>
  );
}

// Specialized loading components
export function PageLoading({
  message = 'Loading page...',
}: {
  message?: string;
}) {
  return (
    <div className="min-h-[400px] flex items-center justify-center">
      <LoadingState state="loading" message={message} size="lg" />
    </div>
  );
}

export function InlineLoading({
  message = 'Loading...',
  className,
}: {
  message?: string;
  className?: string;
}) {
  return (
    <LoadingState
      state="loading"
      message={message}
      size="sm"
      className={cn('py-2', className)}
    />
  );
}

export function ButtonLoading({
  loading,
  children,
  ...props
}: {
  loading: boolean;
  children: React.ReactNode;
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <Button disabled={loading} {...props}>
      {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
      {children}
    </Button>
  );
}

export function FormLoading({
  loading,
  error,
  onRetry,
  children,
}: {
  loading: boolean;
  error?: string | Error;
  onRetry?: () => void;
  children: React.ReactNode;
}) {
  if (loading) {
    return <PageLoading message="Submitting form..." />;
  }

  if (error) {
    return (
      <LoadingState
        state="error"
        error={error}
        onRetry={onRetry}
        className="mb-4"
      />
    );
  }

  return <>{children}</>;
}

// Hook for managing async operations with loading states
export function useAsyncState() {
  const [state, setState] = React.useState<LoadingStateProps['state']>('idle');
  const [error, setError] = React.useState<string | Error | undefined>();

  const execute = React.useCallback(
    async <T,>(
      asyncFn: () => Promise<T>,
      options?: {
        onSuccess?: (result: T) => void;
        onError?: (error: Error) => void;
      }
    ): Promise<T | undefined> => {
      try {
        setState('loading');
        setError(undefined);

        const result = await asyncFn();

        setState('success');

        if (options?.onSuccess) {
          options.onSuccess(result);
        }

        // Reset to idle after a short delay
        setTimeout(() => setState('idle'), 2000);

        return result;
      } catch (err) {
        const error = err instanceof Error ? err : new Error(String(err));
        setState('error');
        setError(error);

        if (options?.onError) {
          options.onError(error);
        }

        return undefined;
      }
    },
    []
  );

  const reset = React.useCallback(() => {
    setState('idle');
    setError(undefined);
  }, []);

  return {
    state,
    error,
    execute,
    reset,
    isLoading: state === 'loading',
    isSuccess: state === 'success',
    isError: state === 'error',
  };
}

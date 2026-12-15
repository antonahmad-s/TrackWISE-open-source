import React, {
  createContext,
  useContext,
  useCallback,
  ReactNode,
} from 'react';
import { useToast } from '@/hooks/use-toast';

export interface GlobalError {
  id: string;
  message: string;
  type: 'error' | 'warning' | 'info' | 'success';
  timestamp: Date;
  context?: string;
  details?: any;
  dismissed?: boolean;
}

interface ErrorContextType {
  errors: GlobalError[];
  addError: (error: Omit<GlobalError, 'id' | 'timestamp'>) => string;
  dismissError: (id: string) => void;
  clearErrors: () => void;
  clearErrorsByType: (type: GlobalError['type']) => void;
}

const ErrorContext = createContext<ErrorContextType | undefined>(undefined);

interface ErrorProviderProps {
  children: ReactNode;
  maxErrors?: number;
  autoDismissDelay?: number; // in milliseconds
}

export function ErrorProvider({
  children,
  maxErrors = 10,
  autoDismissDelay = 5000,
}: ErrorProviderProps) {
  const [errors, setErrors] = React.useState<GlobalError[]>([]);
  const { toast } = useToast();

  const addError = useCallback(
    (errorData: Omit<GlobalError, 'id' | 'timestamp'>): string => {
      const error: GlobalError = {
        ...errorData,
        id: `error-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
        timestamp: new Date(),
      };

      setErrors((prevErrors) => {
        // Remove oldest errors if we exceed the limit
        const newErrors = [error, ...prevErrors].slice(0, maxErrors);
        return newErrors;
      });

      // Show toast notification
      toast({
        title: getErrorTitle(error.type),
        description: error.message,
        variant: error.type === 'error' ? 'destructive' : 'default',
      });

      // Auto-dismiss non-error types after delay
      if (error.type !== 'error' && autoDismissDelay > 0) {
        setTimeout(() => {
          dismissError(error.id);
        }, autoDismissDelay);
      }

      // Log error for debugging
      console.error(
        `[${error.context || 'Global'}] ${error.type.toUpperCase()}:`,
        {
          message: error.message,
          details: error.details,
          timestamp: error.timestamp,
        }
      );

      return error.id;
    },
    [toast, maxErrors, autoDismissDelay]
  );

  const dismissError = useCallback((id: string) => {
    setErrors((prevErrors) =>
      prevErrors.map((err) =>
        err.id === id ? { ...err, dismissed: true } : err
      )
    );

    // Remove dismissed errors after animation
    setTimeout(() => {
      setErrors((prevErrors) => prevErrors.filter((err) => err.id !== id));
    }, 300);
  }, []);

  const clearErrors = useCallback(() => {
    setErrors([]);
  }, []);

  const clearErrorsByType = useCallback((type: GlobalError['type']) => {
    setErrors((prevErrors) => prevErrors.filter((err) => err.type !== type));
  }, []);

  const value: ErrorContextType = {
    errors: errors.filter((err) => !err.dismissed),
    addError,
    dismissError,
    clearErrors,
    clearErrorsByType,
  };

  return (
    <ErrorContext.Provider value={value}>{children}</ErrorContext.Provider>
  );
}

export function useGlobalError() {
  const context = useContext(ErrorContext);
  if (context === undefined) {
    throw new Error('useGlobalError must be used within an ErrorProvider');
  }
  return context;
}

// Convenience hooks for different error types
export function useErrorReporting() {
  const { addError } = useGlobalError();

  return {
    reportError: useCallback(
      (message: string, details?: any, context?: string) =>
        addError({ message, type: 'error', details, context }),
      [addError]
    ),

    reportWarning: useCallback(
      (message: string, details?: any, context?: string) =>
        addError({ message, type: 'warning', details, context }),
      [addError]
    ),

    reportInfo: useCallback(
      (message: string, details?: any, context?: string) =>
        addError({ message, type: 'info', details, context }),
      [addError]
    ),

    reportSuccess: useCallback(
      (message: string, details?: any, context?: string) =>
        addError({ message, type: 'success', details, context }),
      [addError]
    ),
  };
}

function getErrorTitle(type: GlobalError['type']): string {
  switch (type) {
    case 'error':
      return 'Error';
    case 'warning':
      return 'Warning';
    case 'info':
      return 'Information';
    case 'success':
      return 'Success';
    default:
      return 'Notification';
  }
}

// Error boundary that integrates with global error context
export function GlobalErrorBoundary({
  children,
  fallback,
}: {
  children: ReactNode;
  fallback?: ReactNode;
}) {
  const { addError } = useGlobalError();

  return (
    <React.Fragment>
      {children}
      {/* You can add error boundary logic here if needed */}
    </React.Fragment>
  );
}

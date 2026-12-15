import React, { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RefreshCw, Bug, Wifi, Database } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { useErrorHandler } from '@/hooks/useErrorHandler';

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
  onError?: (error: Error, errorInfo: ErrorInfo) => void;
  showErrorDetails?: boolean;
  maxRetries?: number;
}

interface State {
  hasError: boolean;
  error?: Error;
  errorInfo?: ErrorInfo;
  retryCount: number;
  errorType: 'generic' | 'network' | 'validation' | 'auth' | 'server';
}

export class ErrorBoundary extends Component<Props, State> {
  private errorHandler: ReturnType<typeof useErrorHandler> | null = null;

  constructor(props: Props) {
    super(props);
    this.state = {
      hasError: false,
      retryCount: 0,
      errorType: 'generic',
    };
  }

  static getDerivedStateFromError(error: Error): Partial<State> {
    // Categorize the error type
    let errorType: State['errorType'] = 'generic';

    if (
      error.message.includes('fetch') ||
      error.message.includes('network') ||
      error.name === 'NetworkError'
    ) {
      errorType = 'network';
    } else if (
      error.message.includes('validation') ||
      error.message.includes('invalid')
    ) {
      errorType = 'validation';
    } else if (
      error.message.includes('auth') ||
      error.message.includes('unauthorized') ||
      error.message.includes('forbidden')
    ) {
      errorType = 'auth';
    } else if (
      error.message.includes('server') ||
      error.message.includes('500') ||
      error.message.includes('503')
    ) {
      errorType = 'server';
    }

    return {
      hasError: true,
      error,
      errorType,
      retryCount: 0,
    };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('ErrorBoundary caught an error:', error, errorInfo);

    // Log error with context
    const appError = {
      message: error.message,
      code: (error as any).code,
      statusCode: (error as any).statusCode,
      details: {
        componentStack: errorInfo.componentStack,
        errorBoundary: 'ErrorBoundary',
        errorType: this.state.errorType,
      },
      timestamp: new Date(),
    };

    console.error('Formatted error:', appError);

    this.setState({
      error,
      errorInfo,
    });

    // Call the onError callback if provided
    if (this.props.onError) {
      this.props.onError(error, errorInfo);
    }

    // In production, you might want to send this to an error reporting service
    // reportError(error, errorInfo);
  }

  handleRetry = () => {
    const { maxRetries = 3 } = this.props;
    const { retryCount } = this.state;

    if (retryCount < maxRetries) {
      this.setState({
        hasError: false,
        error: undefined,
        errorInfo: undefined,
        retryCount: retryCount + 1,
      });
    }
  };

  handleReload = () => {
    window.location.reload();
  };

  getErrorIcon() {
    switch (this.state.errorType) {
      case 'network':
        return <Wifi className="h-4 w-4" />;
      case 'server':
        return <Database className="h-4 w-4" />;
      case 'auth':
        return <AlertTriangle className="h-4 w-4" />;
      default:
        return <Bug className="h-4 w-4" />;
    }
  }

  getErrorTitle() {
    switch (this.state.errorType) {
      case 'network':
        return 'Connection Error';
      case 'server':
        return 'Server Error';
      case 'auth':
        return 'Authentication Error';
      case 'validation':
        return 'Validation Error';
      default:
        return 'Something went wrong';
    }
  }

  getErrorDescription() {
    switch (this.state.errorType) {
      case 'network':
        return "We're having trouble connecting to our servers. Please check your internet connection and try again.";
      case 'server':
        return 'Our servers are experiencing issues. Please try again in a few moments.';
      case 'auth':
        return 'You need to be logged in to access this feature. Please sign in and try again.';
      case 'validation':
        return 'The data you entered is invalid. Please check your input and try again.';
      default:
        return 'An unexpected error occurred. This has been logged and our team has been notified.';
    }
  }

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }

      const { showErrorDetails = process.env.NODE_ENV === 'development' } =
        this.props;
      const { maxRetries = 3 } = this.props;

      return (
        <div className="min-h-screen flex items-center justify-center p-4">
          <div className="max-w-md w-full">
            <Alert variant="destructive">
              {this.getErrorIcon()}
              <AlertTitle>{this.getErrorTitle()}</AlertTitle>
              <AlertDescription className="mt-2">
                <p className="mb-4">{this.getErrorDescription()}</p>

                {showErrorDetails && this.state.error && (
                  <details className="mb-4">
                    <summary className="cursor-pointer font-medium">
                      Error Details (Development)
                    </summary>
                    <pre className="mt-2 text-xs bg-muted p-2 rounded overflow-auto max-h-32">
                      {this.state.error.toString()}
                      {this.state.errorInfo?.componentStack}
                    </pre>
                  </details>
                )}

                <div className="flex gap-2">
                  <Button
                    onClick={this.handleRetry}
                    disabled={this.state.retryCount >= maxRetries}
                    className="flex-1"
                  >
                    <RefreshCw className="mr-2 h-4 w-4" />
                    Try Again{' '}
                    {this.state.retryCount > 0 &&
                      `(${this.state.retryCount}/${maxRetries})`}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={this.handleReload}
                    className="flex-1"
                  >
                    Reload Page
                  </Button>
                </div>
              </AlertDescription>
            </Alert>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

// Hook version for functional components
export function withErrorBoundary<P extends object>(
  Component: React.ComponentType<P>,
  errorBoundaryProps?: Omit<Props, 'children'>
) {
  const WrappedComponent = (props: P) => (
    <ErrorBoundary {...errorBoundaryProps}>
      <Component {...props} />
    </ErrorBoundary>
  );

  WrappedComponent.displayName = `withErrorBoundary(${
    Component.displayName || Component.name
  })`;

  return WrappedComponent;
}

import React, { Component, ReactNode } from 'react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { RefreshCw, WifiOff } from 'lucide-react';

interface NetworkErrorBoundaryState {
  hasNetworkError: boolean;
  error?: Error;
  errorInfo?: React.ErrorInfo;
  retryCount: number;
}

interface NetworkErrorBoundaryProps {
  children: ReactNode;
  fallback?: ReactNode;
  onError?: (error: Error, errorInfo: React.ErrorInfo) => void;
  maxRetries?: number;
}

export class NetworkErrorBoundary extends Component<
  NetworkErrorBoundaryProps,
  NetworkErrorBoundaryState
> {
  private retryTimeouts: NodeJS.Timeout[] = [];

  constructor(props: NetworkErrorBoundaryProps) {
    super(props);
    this.state = {
      hasNetworkError: false,
      retryCount: 0,
    };
  }

  static getDerivedStateFromError(error: Error): NetworkErrorBoundaryState {
    // Check if it's a network-related error
    const isNetworkError =
      error.message.includes('fetch') ||
      error.message.includes('network') ||
      error.message.includes('connection') ||
      error.message.includes('timeout') ||
      error.name === 'NetworkError' ||
      (error.name === 'TypeError' && error.message.includes('fetch'));

    return {
      hasNetworkError: isNetworkError,
      error,
      retryCount: 0,
    };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    // Log the error
    console.error('Network Error Boundary caught an error:', error, errorInfo);

    // Call the onError callback if provided
    if (this.props.onError) {
      this.props.onError(error, errorInfo);
    }

    this.setState({
      error,
      errorInfo,
    });
  }

  componentWillUnmount() {
    // Clear any pending retry timeouts
    this.retryTimeouts.forEach((timeout) => clearTimeout(timeout));
  }

  handleRetry = () => {
    const { maxRetries = 3 } = this.props;
    const { retryCount } = this.state;

    if (retryCount < maxRetries) {
      // Clear the error state to retry
      this.setState({
        hasNetworkError: false,
        error: undefined,
        errorInfo: undefined,
        retryCount: retryCount + 1,
      });

      // Optionally add a small delay before retry
      const timeout = setTimeout(() => {
        // Force a re-render by updating state
        this.forceUpdate();
      }, 1000);

      this.retryTimeouts.push(timeout);
    }
  };

  handleReload = () => {
    window.location.reload();
  };

  render() {
    if (this.state.hasNetworkError) {
      // Custom fallback UI
      if (this.props.fallback) {
        return this.props.fallback;
      }

      // Default network error UI
      return (
        <div className="min-h-[400px] flex items-center justify-center p-4">
          <div className="max-w-md w-full space-y-4">
            <Alert
              variant="destructive"
              className="border-orange-200 bg-orange-50"
            >
              <WifiOff className="h-4 w-4" />
              <AlertTitle className="text-orange-800">
                Connection Problem
              </AlertTitle>
              <AlertDescription className="text-orange-700">
                We're having trouble connecting to our servers. This might be
                due to:
                <ul className="list-disc list-inside mt-2 space-y-1">
                  <li>Poor internet connection</li>
                  <li>Server maintenance</li>
                  <li>Temporary network issues</li>
                </ul>
              </AlertDescription>
            </Alert>

            <div className="flex gap-2">
              <Button
                onClick={this.handleRetry}
                disabled={this.state.retryCount >= (this.props.maxRetries || 3)}
                className="flex-1"
              >
                <RefreshCw className="h-4 w-4 mr-2" />
                Try Again{' '}
                {this.state.retryCount > 0 &&
                  `(${this.state.retryCount}/${this.props.maxRetries || 3})`}
              </Button>
              <Button
                variant="outline"
                onClick={this.handleReload}
                className="flex-1"
              >
                Reload Page
              </Button>
            </div>

            {process.env.NODE_ENV === 'development' && this.state.error && (
              <details className="mt-4 p-3 bg-gray-100 rounded text-sm">
                <summary className="cursor-pointer font-medium">
                  Error Details (Development)
                </summary>
                <pre className="mt-2 whitespace-pre-wrap text-xs">
                  {this.state.error.message}
                  {this.state.error.stack && `\n\n${this.state.error.stack}`}
                </pre>
              </details>
            )}
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

// HOC for easier usage
export function withNetworkErrorBoundary<P extends object>(
  Component: React.ComponentType<P>,
  errorBoundaryProps?: Omit<NetworkErrorBoundaryProps, 'children'>
) {
  const WrappedComponent = (props: P) => (
    <NetworkErrorBoundary {...errorBoundaryProps}>
      <Component {...props} />
    </NetworkErrorBoundary>
  );

  WrappedComponent.displayName = `withNetworkErrorBoundary(${
    Component.displayName || Component.name
  })`;

  return WrappedComponent;
}

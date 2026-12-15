// components/create-bug/FormStates.tsx
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { AlertCircle, ArrowLeft, RefreshCcw } from 'lucide-react';

interface UnauthorizedViewProps {
  onBack: () => void;
}

export function UnauthorizedView({ onBack }: UnauthorizedViewProps) {
  return (
    <div className="max-w-4xl mx-auto py-10 px-4 space-y-6">
      <div className="flex items-center gap-4">
        <Button
          variant="ghost"
          size="icon"
          onClick={onBack}
          aria-label="Go back"
        >
          <ArrowLeft className="h-4 w-4" />
        </Button>
      </div>
      <Alert variant="destructive">
        <AlertCircle className="h-4 w-4" />
        <AlertDescription>
          You don't have permission to create bug reports. Only QA and Developer
          roles can create bugs.
        </AlertDescription>
      </Alert>
      <Button onClick={onBack} variant="outline">
        <ArrowLeft className="h-4 w-4 mr-2" />
        Back to Bug List
      </Button>
    </div>
  );
}

export function LoadingView() {
  return (
    <div className="max-w-4xl mx-auto py-10 px-4 text-center">
      <div
        className="inline-flex items-center gap-3"
        role="status"
        aria-live="polite"
      >
        <div
          className="h-5 w-5 animate-spin rounded-full border-2 border-primary border-t-transparent"
          aria-hidden="true"
        />
        <p className="text-muted-foreground">Loading form...</p>
      </div>
    </div>
  );
}

interface ErrorViewProps {
  error: Error;
  onRetry: () => void;
}

export function ErrorView({ error, onRetry }: ErrorViewProps) {
  return (
    <div className="max-w-4xl mx-auto py-10 px-4 space-y-6">
      <Alert variant="destructive">
        <AlertCircle className="h-4 w-4" />
        <AlertDescription>
          Failed to load form data: {error.message}
        </AlertDescription>
      </Alert>
      <Button onClick={onRetry} variant="outline">
        <RefreshCcw className="h-4 w-4 mr-2" />
        Retry
      </Button>
    </div>
  );
}
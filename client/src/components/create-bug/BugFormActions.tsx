import { Button } from '@/components/ui/button';
import { Loader2 } from 'lucide-react';

interface BugFormActionsProps {
  isSubmitting: boolean;
  onCancel: () => void;
}

export function BugFormActions({
  isSubmitting,
  onCancel,
}: BugFormActionsProps) {
  return (
    <div className="flex gap-4">
      <Button
        type="submit"
        disabled={isSubmitting}
        className="flex-1"
        size="lg"
        aria-label="Submit bug report"
      >
        {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        Create Bug Report
      </Button>
      <Button
        type="button"
        variant="outline"
        onClick={onCancel}
        size="lg"
        aria-label="Cancel and go back to bug list"
      >
        Cancel
      </Button>
    </div>
  );
}

import { Button } from '@/components/ui/button';
import { ArrowLeft } from 'lucide-react';

interface BugFormHeaderProps {
  onBack: () => void;
}

export function BugFormHeader({ onBack }: BugFormHeaderProps) {
  return (
    <div className="flex items-center gap-4">
      <Button
        variant="ghost"
        size="icon"
        onClick={onBack}
        className="min-h-[48px] min-w-[48px]"
      >
        <ArrowLeft className="h-4 w-4" />
      </Button>
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Create Bug Report</h1>
        <p className="text-muted-foreground">
          Fill in the details below to report a new bug
        </p>
      </div>
    </div>
  );
}

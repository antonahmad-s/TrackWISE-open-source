// components/create-bug/FormAccessibility.tsx
import { useEffect } from 'react';
import { Info } from 'lucide-react';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';

/**
 * Keyboard Shortcuts Help Component
 * Displays available keyboard shortcuts for the form
 */
export function KeyboardShortcutsHelp() {
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
            aria-label="View keyboard shortcuts"
          >
            <Info className="h-3 w-3" />
            <span>Keyboard shortcuts</span>
          </button>
        </TooltipTrigger>
        <TooltipContent side="top" className="max-w-xs">
          <div className="space-y-2">
            <p className="font-semibold text-sm">Keyboard Shortcuts</p>
            <ul className="space-y-1 text-xs">
              <li>
                <kbd className="px-1 py-0.5 bg-muted rounded text-[10px]">
                  Alt
                </kbd>{' '}
                +{' '}
                <kbd className="px-1 py-0.5 bg-muted rounded text-[10px]">
                  →
                </kbd>{' '}
                : Next step
              </li>
              <li>
                <kbd className="px-1 py-0.5 bg-muted rounded text-[10px]">
                  Alt
                </kbd>{' '}
                +{' '}
                <kbd className="px-1 py-0.5 bg-muted rounded text-[10px]">
                  ←
                </kbd>{' '}
                : Previous step
              </li>
              <li>
                <kbd className="px-1 py-0.5 bg-muted rounded text-[10px]">
                  Ctrl
                </kbd>{' '}
                +{' '}
                <kbd className="px-1 py-0.5 bg-muted rounded text-[10px]">
                  S
                </kbd>{' '}
                : Submit form
              </li>
            </ul>
          </div>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

/**
 * Announce screen reader messages for dynamic content
 */
export function useScreenReaderAnnouncement(message: string, enabled = true) {
  useEffect(() => {
    if (!enabled || !message) return;

    const announcement = document.createElement('div');
    announcement.setAttribute('role', 'status');
    announcement.setAttribute('aria-live', 'polite');
    announcement.setAttribute('aria-atomic', 'true');
    announcement.className = 'sr-only';
    announcement.textContent = message;

    document.body.appendChild(announcement);

    const timeout = setTimeout(() => {
      document.body.removeChild(announcement);
    }, 1000);

    return () => {
      clearTimeout(timeout);
      if (document.body.contains(announcement)) {
        document.body.removeChild(announcement);
      }
    };
  }, [message, enabled]);
}

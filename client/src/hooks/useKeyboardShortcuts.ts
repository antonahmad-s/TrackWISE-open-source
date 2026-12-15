// hooks/useKeyboardShortcuts.ts
import { useEffect } from 'react';

interface KeyboardShortcut {
  key: string;
  ctrl?: boolean;
  alt?: boolean;
  shift?: boolean;
  callback: (e: KeyboardEvent) => void;
  description?: string;
}

/**
 * Custom hook for managing keyboard shortcuts
 * Provides a clean way to add/remove keyboard event listeners
 */
export function useKeyboardShortcuts(shortcuts: KeyboardShortcut[]) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      shortcuts.forEach((shortcut) => {
        const ctrlMatch = shortcut.ctrl ? event.ctrlKey || event.metaKey : true;
        const altMatch = shortcut.alt ? event.altKey : !event.altKey;
        const shiftMatch = shortcut.shift ? event.shiftKey : !event.shiftKey;
        const keyMatch = event.key.toLowerCase() === shortcut.key.toLowerCase();

        if (keyMatch && ctrlMatch && altMatch && shiftMatch) {
          event.preventDefault();
          shortcut.callback(event);
        }
      });
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [shortcuts]);
}

/**
 * Hook specifically for form navigation shortcuts
 */
export function useFormShortcuts({
  onNext,
  onPrevious,
  onSubmit,
  canGoNext,
  canGoPrevious,
}: {
  onNext: () => void;
  onPrevious: () => void;
  onSubmit: () => void;
  canGoNext: boolean;
  canGoPrevious: boolean;
}) {
  useKeyboardShortcuts([
    {
      key: 'ArrowRight',
      alt: true,
      callback: () => {
        if (canGoNext) onNext();
      },
      description: 'Alt + → : Next step',
    },
    {
      key: 'ArrowLeft',
      alt: true,
      callback: () => {
        if (canGoPrevious) onPrevious();
      },
      description: 'Alt + ← : Previous step',
    },
    {
      key: 's',
      ctrl: true,
      callback: (e) => {
        e.preventDefault();
        onSubmit();
      },
      description: 'Ctrl/Cmd + S : Submit form',
    },
  ]);
}

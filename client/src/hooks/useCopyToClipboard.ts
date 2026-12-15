import { useState, useCallback } from 'react';

/**
 * Hook for copy-to-clipboard functionality
 * Shows temporary "copied" feedback after successful copy
 *
 * @returns Object with copied state and copy function
 *
 * @example
 * ```tsx
 * const { copied, copy } = useCopyToClipboard();
 *
 * <Button onClick={() => copy(text)}>
 *   {copied ? <Check /> : <Copy />}
 * </Button>
 * ```
 */
export function useCopyToClipboard() {
  const [copied, setCopied] = useState(false);

  const copy = useCallback(async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);

      // Reset after 2 seconds
      setTimeout(() => setCopied(false), 2000);
    } catch (error) {
      console.error('Failed to copy to clipboard:', error);
    }
  }, []);

  return { copied, copy };
}

// hooks/useMediaQuery.ts
import { useEffect, useState } from 'react';

/**
 * SSR-safe media query hook with proper cleanup
 * @param query - CSS media query string
 * @returns boolean indicating if query matches
 */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState<boolean>(() => {
    // SSR: always return false initially
    if (typeof window === 'undefined') return false;

    // CSR: compute initial value
    return window.matchMedia(query).matches;
  });

  useEffect(() => {
    // Skip on server
    if (typeof window === 'undefined') return;

    const mediaQuery = window.matchMedia(query);

    // Immediately update if initial value was incorrect
    setMatches(mediaQuery.matches);

    const handler = (event: MediaQueryListEvent) => {
      setMatches(event.matches);
    };

    // Modern API (preferred)
    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', handler);
      return () => mediaQuery.removeEventListener('change', handler);
    }

    // Legacy API fallback
    mediaQuery.addListener(handler);
    return () => mediaQuery.removeListener(handler);
  }, [query]);

  return matches;
}

import { useState, useEffect } from 'react';

/**
 * Debounce hook to delay value updates
 * Prevents excessive API calls during rapid user input
 *
 * @example
 * ```tsx
 * const [searchQuery, setSearchQuery] = useState('');
 * const debouncedSearch = useDebounce(searchQuery, 300);
 *
 * // debouncedSearch only updates 300ms after user stops typing
 * useQuery(['results', debouncedSearch], fetchResults);
 * ```
 *
 * @param value - The value to debounce
 * @param delay - Delay in milliseconds before updating the value
 * @returns The debounced value
 */
export function useDebounce<T>(value: T, delay: number): T {
  const [debouncedValue, setDebouncedValue] = useState<T>(value);

  useEffect(() => {
    // Set timeout to update debounced value after delay
    const handler = setTimeout(() => {
      setDebouncedValue(value);
    }, delay);

    // Cleanup: cancel timeout if value changes before delay expires
    // This prevents the update if user continues typing
    return () => {
      clearTimeout(handler);
    };
  }, [value, delay]);

  return debouncedValue;
}

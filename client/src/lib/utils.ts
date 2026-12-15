import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { getParameterDisplayValue } from '@shared/parameter-utils';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Safely renders a custom field value for display in the UI
 * Handles various data types and edge cases securely
 * Now supports parameter options for dynamic display
 */
export function renderCustomFieldValue(
  customFields: any,
  fieldName: string,
  isApiFormat: boolean = true,
  parameterOptions?: string[] // Optional: parameter options for dynamic display
): string {
  try {
    // Ensure fieldName is a valid string
    if (typeof fieldName !== 'string' || !fieldName.trim()) {
      return '—';
    }

    let parsedFields: Record<string, any> = {};

    // Handle different input formats
    if (isApiFormat && customFields) {
      if (typeof customFields === 'string') {
        // Safely parse JSON with error handling
        try {
          parsedFields = JSON.parse(customFields);
        } catch (error) {
          console.warn(
            `Invalid JSON in customFields for field ${fieldName}:`,
            error
          );
          return '—'; // Return dash for invalid JSON
        }
      } else if (typeof customFields === 'object' && customFields !== null) {
        parsedFields = customFields;
      }
      // If customFields is not string or object in API format, treat as empty
    } else if (
      !isApiFormat &&
      typeof customFields === 'object' &&
      customFields !== null
    ) {
      // When not in API format, use the object directly
      parsedFields = customFields;
    }

    const value = parsedFields[fieldName];

    // Handle null, undefined, empty string
    if (value == null || value === '') {
      return '—';
    }

    // Handle arrays
    if (Array.isArray(value)) {
      if (value.length === 0) {
        return '—';
      }
      // Convert each item to string and filter out null/empty values
      const stringValues = value
        .map((item) => {
          if (item == null || item === '') return null;
          if (typeof item === 'boolean') return item ? 'Yes' : 'No';
          if (typeof item === 'object') return '[Object]';
          return String(item);
        })
        .filter((item) => item != null && item !== '');

      return stringValues.length > 0 ? stringValues.join(', ') : '—';
    }

    // Handle objects (show [Object] to avoid [object Object])
    if (typeof value === 'object') {
      return '[Object]';
    }

    // Handle functions, symbols, etc.
    if (typeof value === 'function' || typeof value === 'symbol') {
      return '[Function]';
    }

    // Handle boolean values
    if (typeof value === 'boolean') {
      return value ? 'Yes' : 'No';
    }

    // Convert to string for all other types (numbers, strings, etc.)
    const stringValue = String(value).trim();

    // If parameter options provided, try to get canonical display value
    if (parameterOptions && parameterOptions.length > 0 && stringValue) {
      const displayValue = getParameterDisplayValue(
        stringValue,
        parameterOptions
      );
      return displayValue || stringValue || '—';
    }

    return stringValue || '—';
  } catch (error) {
    console.error(`Error rendering custom field ${fieldName}:`, error);
    return '—';
  }
}

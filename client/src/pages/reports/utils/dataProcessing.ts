/**
 * Data Processing Utilities for Reports
 * Extracted from Reports.tsx for better organization and testability
 */

/**
 * Deduplicate array values case-insensitively
 * Keeps first occurrence of each unique value (case-insensitive)
 */
export const dedupeCaseInsensitive = (values: string[]): string[] => {
  const seen = new Set<string>();
  const result: string[] = [];

  values.forEach((val) => {
    if (!val || typeof val !== 'string') return;

    const key = val.toLowerCase().trim();
    if (!seen.has(key) && key.length > 0) {
      seen.add(key);
      result.push(val); // Keep original casing of first occurrence
    }
  });

  return result;
};

/**
 * Extract option values from parameter options
 * Handles both string arrays and object arrays with value/label properties
 */
export const extractOptionValues = (options: any): string[] => {
  if (!options) return [];
  if (Array.isArray(options)) {
    return options
      .map((opt) => {
        if (typeof opt === 'string') return opt.trim();
        if (typeof opt === 'object' && opt.value) return opt.value.trim();
        if (typeof opt === 'object' && opt.label) return opt.label.trim();
        return '';
      })
      .filter(Boolean);
  }
  return [];
};

/**
 * Parse custom fields from bug data
 * Handles both string (JSON) and object formats
 */
export const parseCustomFields = (
  customFields: any
): Record<string, unknown> => {
  if (!customFields) return {};
  if (typeof customFields === 'string') {
    try {
      return JSON.parse(customFields);
    } catch (error) {
      console.warn('[Reports] Failed to parse customFields string', error);
      return {};
    }
  }
  if (typeof customFields === 'object' && !Array.isArray(customFields)) {
    return customFields as Record<string, unknown>;
  }
  return {};
};

/**
 * Pick canonical value from options list
 * Performs case-insensitive matching to find the correct casing
 */
export const pickCanonicalValue = (
  value: unknown,
  options: string[] = []
): string => {
  if (value === undefined || value === null) return '';
  const stringValue = typeof value === 'string' ? value : String(value);
  const trimmed = stringValue.trim();
  if (!trimmed) return '';

  const match = options.find(
    (opt) =>
      typeof opt === 'string' && opt.toLowerCase() === trimmed.toLowerCase()
  );
  return match || trimmed;
};

/**
 * Get bug value for a specific parameter
 * Checks custom fields first, then falls back to bug property
 */
export const getBugValueForParam = (
  bug: Record<string, any>,
  param: Record<string, any>,
  parsedCustomFields: Record<string, unknown>
) => {
  const fromCustom = parsedCustomFields[param.field];
  if (fromCustom !== undefined && fromCustom !== null && fromCustom !== '') {
    return fromCustom;
  }
  return bug?.[param.field];
};

/**
 * Normalize filter value for comparison
 * Handles status, priority, severity normalization
 */
export const normalizeFilterValue = (
  type:
    | 'status'
    | 'priority'
    | 'severity'
    | 'environment'
    | 'service'
    | 'projectName',
  value: string,
  options: string[]
): string => {
  if (!value) return '';

  // For status, priority, severity - use canonical value from options
  const canonical = pickCanonicalValue(value, options);
  return canonical;
};

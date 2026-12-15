/**
 * Dynamic Parameter Utilities
 *
 * Provides case-insensitive normalization for dynamic parameters
 * without hardcoded lists. Works with any parameter values from database.
 */

/**
 * Normalize a value against a list of valid options (case-insensitive)
 * Returns the canonical value from the options list if found, otherwise returns lowercase value
 */
export function normalizeParameterValue(
  value: string | null | undefined,
  validOptions: string[] = []
): string {
  if (!value || typeof value !== 'string') {
    return '';
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return '';
  }

  // If no valid options provided, just return lowercase
  if (!validOptions || validOptions.length === 0) {
    return trimmed.toLowerCase();
  }

  // Create case-insensitive lookup map
  const lowerToCanonical = new Map<string, string>();
  validOptions.forEach((option) => {
    if (option && typeof option === 'string') {
      lowerToCanonical.set(option.toLowerCase(), option);
    }
  });

  // Find canonical value (case-insensitive match)
  const canonical = lowerToCanonical.get(trimmed.toLowerCase());

  // Return canonical if found, otherwise return lowercase
  return canonical || trimmed.toLowerCase();
}

/**
 * Batch normalize multiple values
 */
export function normalizeParameterValues(
  values: (string | null | undefined)[],
  validOptions: string[] = []
): string[] {
  return values
    .map((v) => normalizeParameterValue(v, validOptions))
    .filter((v) => v !== '');
}

/**
 * Check if a value is valid against options (case-insensitive)
 */
export function isValidParameterValue(
  value: string | null | undefined,
  validOptions: string[]
): boolean {
  if (!value || !validOptions || validOptions.length === 0) {
    return false;
  }

  const trimmedLower = value.trim().toLowerCase();
  return validOptions.some((opt) => opt.toLowerCase() === trimmedLower);
}

/**
 * Extract unique values from an array (case-insensitive dedup)
 */
export function uniqueParameterValues(values: string[]): string[] {
  const seen = new Map<string, string>();

  values.forEach((value) => {
    if (value && typeof value === 'string') {
      const lower = value.toLowerCase();
      if (!seen.has(lower)) {
        seen.set(lower, value);
      }
    }
  });

  return Array.from(seen.values());
}

/**
 * Get display value for a parameter value based on parameter options
 * This function handles case-insensitive matching and returns the canonical value from options
 * If value is found in options (case-insensitive), return the option value
 * Otherwise, return the value as-is for display
 */
export function getParameterDisplayValue(
  value: string | null | undefined,
  parameterOptions: string[] = []
): string {
  if (!value || typeof value !== 'string') {
    return '';
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return '';
  }

  // If no options provided, just return the value as-is
  if (!parameterOptions || parameterOptions.length === 0) {
    return trimmed;
  }

  // Try to find matching option (case-insensitive)
  const matchedOption = parameterOptions.find(
    (option) => option && option.toLowerCase() === trimmed.toLowerCase()
  );

  // Return matched option (preserves original casing from database)
  // or original value if no match found
  return matchedOption || trimmed;
}

/**
 * Extract option values from parameter data
 * Handles both array and comma-separated string formats
 */
export function extractParameterOptions(options: unknown): string[] {
  if (!options) return [];

  if (Array.isArray(options)) {
    return options
      .map((opt) => (typeof opt === 'string' ? opt.trim() : String(opt).trim()))
      .filter(Boolean);
  }

  if (typeof options === 'string') {
    return options
      .split(',')
      .map((opt) => opt.trim())
      .filter(Boolean);
  }

  return [];
}

/**
 * Get options for a specific parameter field from parameters data
 */
export function getParameterOptions(
  parametersData: any,
  fieldName: string
): string[] {
  if (!parametersData?.data || !Array.isArray(parametersData.data)) {
    return [];
  }

  const param = parametersData.data.find((p: any) => p.field === fieldName);
  if (!param) return [];

  return extractParameterOptions(param.options);
}

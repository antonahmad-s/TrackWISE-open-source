// server/utils/validation.utils.ts - Validation and helper utilities
import {
  normalizeEnvironmentOptions,
  matchEnvironmentToOptions,
} from '@shared/normalizers';

/**
 * Extract option values from various formats
 */
export const extractOptionValues = (options: any): string[] => {
  if (!options) return [];
  if (Array.isArray(options)) return options;
  if (typeof options === 'string') {
    return options.split(',').map((opt) => opt.trim());
  }
  return [];
};

/**
 * Auto-add new option values to a parameter if they don't exist
 * Only works for 'select' and 'multiselect' type parameters
 * This allows new values from sheet imports to automatically appear in Report filters
 */
export const autoAddParameterOptions = async (
  sb: any,
  fieldName: string,
  newValue: string | string[] | null | undefined
): Promise<{ added: string[]; skipped: string[] }> => {
  const result = { added: [] as string[], skipped: [] as string[] };

  // Skip if no value provided
  if (!newValue) return result;

  // Normalize to array
  const valuesToAdd = Array.isArray(newValue) ? newValue : [newValue];

  // Filter out empty values and ensure strings
  const validValues = valuesToAdd
    .map((v) => (typeof v === 'string' ? v.trim() : ''))
    .filter((v) => v !== '');

  if (validValues.length === 0) return result;

  try {
    // Fetch the parameter
    const { data: param, error } = await sb
      .from('bug_parameters')
      .select('id, field, type, options')
      .eq('field', fieldName)
      .eq('is_active', 1)
      .maybeSingle();

    if (error || !param) {
      // Parameter not found, skip silently
      return result;
    }

    // Only process select/multiselect types
    if (param.type !== 'select' && param.type !== 'multiselect') {
      return result;
    }

    // Extract current options
    const currentOptions = extractOptionValues(param.options);
    const currentOptionsLower = currentOptions.map((o: string) =>
      o.toLowerCase()
    );

    // Find new values that don't exist (case-insensitive check)
    const newOptions: string[] = [];
    for (const value of validValues) {
      if (!currentOptionsLower.includes(value.toLowerCase())) {
        newOptions.push(value);
        result.added.push(value);
      } else {
        result.skipped.push(value);
      }
    }

    // Update if there are new options
    if (newOptions.length > 0) {
      const updatedOptions = [...currentOptions, ...newOptions];

      await sb
        .from('bug_parameters')
        .update({
          options: updatedOptions,
          updated_at: new Date().toISOString(),
        })
        .eq('id', param.id);

      console.log(
        `[AutoAddOptions] Added options to '${fieldName}':`,
        newOptions
      );
    }
  } catch (err: any) {
    console.error(`[AutoAddOptions] Error for field '${fieldName}':`, err);
  }

  return result;
};

/**
 * Get environment options from database
 */
export const getEnvironmentOptions = async (sb: any): Promise<string[]> => {
  const { data: param, error } = await sb
    .from('bug_parameters')
    .select('options')
    .eq('field', 'environment')
    .eq('is_active', 1)
    .maybeSingle();

  if (error) {
    console.error('Error fetching environment parameters:', error);
  }

  return normalizeEnvironmentOptions(param?.options);
};

/**
 * Resolve environment value from options
 */
export const resolveEnvironmentFromOptions = (
  rawValue: unknown,
  options: string[]
): { value: string | null; provided: boolean; error?: string } => {
  if (rawValue === undefined) {
    return { value: options[0] ?? 'staging', provided: false };
  }

  if (rawValue === null || rawValue === '') {
    return { value: null, provided: true };
  }

  const matched = matchEnvironmentToOptions(rawValue, options);
  if (!matched) {
    return {
      value: null,
      provided: true,
      error: `Environment must be one of: ${options.join(', ')}`,
    };
  }

  return { value: matched, provided: true };
};

/**
 * Format timestamp to DD/MM/YYYY HH:mm:ss
 */
export const formatTimestamp = (isoString: string): string => {
  const date = new Date(isoString);
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const seconds = String(date.getSeconds()).padStart(2, '0');
  return `${day}/${month}/${year} ${hours}:${minutes}:${seconds}`;
};

/**
 * Simple in-memory rate limiting helper
 */
const rateLimitMap = new Map<string, { count: number; resetTime: number }>();

export const checkRateLimit = (
  ip: string,
  maxRequests = 10,
  windowMs = 60000
): boolean => {
  const now = Date.now();
  const record = rateLimitMap.get(ip);

  if (!record || now > record.resetTime) {
    rateLimitMap.set(ip, { count: 1, resetTime: now + windowMs });
    return true;
  }

  if (record.count >= maxRequests) {
    return false;
  }

  record.count++;
  return true;
};

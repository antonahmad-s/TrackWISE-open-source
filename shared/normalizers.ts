// Status values are now dynamic from bug_parameters table
// Keep this for backward compatibility but don't enforce normalization
const STATUS_VALUES = [
  'Open',
  'Feedback',
  'Testing',
  'Dev Done',
  'Need Discussion',
  'Reject',
  'In Progress',
  'Improvement',
  'Duplicate',
  "Can't Reproduce",
  "Won't Fix",
  'Done',
  // Legacy values for backward compatibility
  'new',
  'in_progress',
  'testing',
  'resolved',
  'closed',
] as const;

const PRIORITY_VALUES = [
  'blocker',
  'critical',
  'high',
  'medium',
  'low',
] as const;

const SEVERITY_VALUES = [
  'unset',
  'critical',
  'major',
  'minor',
  'trivial',
] as const;

const ENVIRONMENT_VALUES = ['staging', 'uat', 'production'] as const;

const SERVICE_VALUES = [
  'be',
  'fe',
  'web-app',
  'mobile-app',
  'admin-panel',
  'integration',
  'portal',
] as const;

const SERVICE_TYPE_VALUES = [
  'mobile',
  'web',
  'api',
  'backend',
  'frontend',
  'desktop',
] as const;

type ImmutableArray<T> = readonly T[];

type StatusValue = (typeof STATUS_VALUES)[number];
type PriorityValue = (typeof PRIORITY_VALUES)[number];
type SeverityValue = (typeof SEVERITY_VALUES)[number];
type EnvironmentValue = (typeof ENVIRONMENT_VALUES)[number];
type ServiceValue = (typeof SERVICE_VALUES)[number];
type ServiceTypeValue = (typeof SERVICE_TYPE_VALUES)[number];

const normalizeInput = (value: unknown): string | null => {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (value === null || value === undefined) {
    return null;
  }
  return String(value).trim() || null;
};

const normalizeByLookup = <T extends string>(
  value: unknown,
  allowed: ImmutableArray<T>,
  transformer: (input: string) => string
): T | null => {
  const input = normalizeInput(value);
  if (!input) return null;

  const transformed = transformer(input);
  const match = allowed.find((allowedValue) => allowedValue === transformed);
  return (match as T | undefined) ?? null;
};

const toUnderscore = (value: string) =>
  value
    .toLowerCase()
    .replace(/[-\s]+/g, '_')
    .replace(/__+/g, '_');

const toLowerNoSpace = (value: string) =>
  value.toLowerCase().replace(/\s+/g, '');

// Since status is now dynamic from parameters, just validate and trim
// Don't force case transformation to preserve original parameter values
export const normalizeStatusValue = (value: unknown): StatusValue | null => {
  const normalized = normalizeInput(value);
  if (!normalized) return null;
  // Return as-is to preserve case from parameters
  return normalized as StatusValue;
};

export const normalizePriorityValue = (value: unknown): PriorityValue | null =>
  normalizeByLookup<PriorityValue>(value, PRIORITY_VALUES, (input) =>
    input.toLowerCase()
  );

export const normalizeSeverityValue = (value: unknown): SeverityValue | null =>
  normalizeByLookup<SeverityValue>(value, SEVERITY_VALUES, (input) =>
    input.toLowerCase()
  );

export const normalizeEnvironmentValue = (
  value: unknown
): EnvironmentValue | null => {
  const normalized = normalizeInput(value);
  if (!normalized) return null;

  const simplified = toLowerNoSpace(normalized);

  if (simplified === 'prod' || simplified === 'production') {
    return 'production';
  }
  if (simplified === 'stage' || simplified === 'staging') {
    return 'staging';
  }
  if (simplified === 'uat' || simplified === 'useracceptancetesting') {
    return 'uat';
  }

  return normalizeByLookup<EnvironmentValue>(
    normalized,
    ENVIRONMENT_VALUES,
    (input) => input.toLowerCase()
  );
};

const isSafeEnvironmentString = (value: string) =>
  value.length > 0 && value.length <= 50 && /^[a-zA-Z0-9_\-\s]+$/.test(value);

export const sanitizeEnvironmentOption = (value: unknown): string | null => {
  const normalized = normalizeEnvironmentValue(value);
  if (normalized) return normalized;

  const input = normalizeInput(value);
  if (!input || !isSafeEnvironmentString(input)) return null;

  return input;
};

const dedupeCaseInsensitive = (values: string[]): string[] => {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const value of values) {
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(value);
  }

  return result;
};

export const normalizeEnvironmentOptions = (
  options: unknown,
  fallback: string[] = Array.from(ENVIRONMENT_VALUES)
): string[] => {
  const rawOptions = Array.isArray(options)
    ? options
    : typeof options === 'string'
      ? [options]
      : [];

  const seen = new Set<string>();
  const normalized: string[] = [];

  for (const option of rawOptions) {
    const input = normalizeInput(option);
    if (!input) continue;

    const normalizedAlias = normalizeEnvironmentValue(input);
    const safeOriginal = isSafeEnvironmentString(input) ? input : null;

    // Prefer the original casing if it's safe; otherwise fall back to the normalized alias
    const candidate = safeOriginal ?? normalizedAlias;
    if (!candidate) continue;

    const dedupeKey = (normalizedAlias ?? candidate).toLowerCase();
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    normalized.push(candidate);
  }

  if (normalized.length > 0) return normalized;

  return dedupeCaseInsensitive(
    (fallback || [])
      .map((opt) => (typeof opt === 'string' ? opt.trim() : ''))
      .filter(Boolean)
  );
};

export const matchEnvironmentToOptions = (
  value: unknown,
  options: string[]
): string | null => {
  const safeValue = sanitizeEnvironmentOption(value);
  if (!safeValue) return null;

  const match = options.find(
    (option) => option.toLowerCase() === safeValue.toLowerCase()
  );

  return match ?? null;
};

export const normalizeServiceValue = (value: unknown): ServiceValue | null => {
  const normalized = normalizeByLookup<ServiceValue>(
    value,
    SERVICE_VALUES,
    (input) => toLowerNoSpace(input)
  );

  if (normalized) return normalized;

  const input = normalizeInput(value);
  if (!input) return null;

  const simple = toLowerNoSpace(input);

  const aliases: Record<string, ServiceValue> = {
    be: 'be',
    fe: 'fe',
    backoffice: 'admin-panel',
    'back-office': 'admin-panel',
    admin: 'admin-panel',
    webapp: 'web-app',
    mobileapp: 'mobile-app',
  };

  return aliases[simple] ?? (simple as ServiceValue);
};

export const normalizeServiceTypeValue = (
  value: unknown
): ServiceTypeValue | null => {
  const normalized = normalizeByLookup<ServiceTypeValue>(
    value,
    SERVICE_TYPE_VALUES,
    (input) => input.toLowerCase()
  );

  if (normalized) return normalized;

  const input = normalizeInput(value);
  if (!input) return null;

  const simple = toLowerNoSpace(input);

  const aliases: Record<string, ServiceTypeValue> = {
    be: 'backend',
    fe: 'frontend',
    mob: 'mobile',
    ios: 'mobile',
    android: 'mobile',
    webapp: 'web',
    website: 'web',
  };

  return aliases[simple] ?? null;
};

const toTitleCase = (value: string) =>
  value
    .split(/[\s_]+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');

export const formatStatusLabel = (value: unknown): string => {
  const input = normalizeInput(value);
  if (!input) return 'Unknown';

  // Since status values are now dynamic from parameters,
  // just return the value as-is (already properly formatted in DB)
  return input;
};

export const formatPriorityLabel = (value: unknown): string => {
  const normalized = normalizePriorityValue(value);
  if (!normalized) {
    const input = normalizeInput(value);
    return input ? toTitleCase(input) : 'Unknown';
  }

  const labels: Record<PriorityValue, string> = {
    blocker: 'Blocker',
    critical: 'Critical',
    high: 'High',
    medium: 'Medium',
    low: 'Low',
  };

  return labels[normalized];
};

export const formatSeverityLabel = (value: unknown): string => {
  const normalized = normalizeSeverityValue(value);
  if (!normalized) {
    const input = normalizeInput(value);
    return input ? toTitleCase(input) : 'Unknown';
  }

  const labels: Record<SeverityValue, string> = {
    unset: 'Unset',
    critical: 'Critical',
    major: 'Major',
    minor: 'Minor',
    trivial: 'Trivial',
  };

  return labels[normalized];
};

export const formatEnvironmentLabel = (value: unknown): string => {
  const normalized = normalizeEnvironmentValue(value);
  if (!normalized) {
    const input = normalizeInput(value);
    if (!input) return 'Unknown';
    // Preserve short environment codes like "TO" in uppercase
    return input.length <= 3 ? input.toUpperCase() : toTitleCase(input);
  }

  const labels: Record<EnvironmentValue, string> = {
    production: 'Production',
    staging: 'Staging',
    uat: 'UAT',
  };

  return labels[normalized];
};

export const formatServiceLabel = (value: unknown): string => {
  const normalized = normalizeServiceValue(value);
  if (!normalized) {
    const input = normalizeInput(value);
    return input ? toTitleCase(input) : 'Unknown';
  }

  const labels: Record<ServiceValue, string> = {
    be: 'BE',
    fe: 'FE',
    'admin-panel': 'Admin Panel',
    portal: 'Portal',
    integration: 'Integration',
    'web-app': 'Web App',
    'mobile-app': 'Mobile App',
  };

  return labels[normalized];
};

export const formatServiceTypeLabel = (value: unknown): string => {
  const normalized = normalizeServiceTypeValue(value);
  if (!normalized) {
    const input = normalizeInput(value);
    return input ? toTitleCase(input) : 'Unknown';
  }

  const labels: Record<ServiceTypeValue, string> = {
    mobile: 'Mobile',
    web: 'Web',
    api: 'API',
    backend: 'Backend',
    frontend: 'Frontend',
    desktop: 'Desktop',
  };

  return labels[normalized];
};

export const uniqueValues = <T>(values: (T | null | undefined)[]): T[] => {
  const seen = new Set<T>();
  const result: T[] = [];
  for (const value of values) {
    if (value === null || value === undefined) continue;
    if (seen.has(value)) continue;
    seen.add(value);
    result.push(value);
  }
  return result;
};

export type NormalizedStatus = StatusValue;
export type NormalizedPriority = PriorityValue;
export type NormalizedSeverity = SeverityValue;
export type NormalizedEnvironment = EnvironmentValue;
export type NormalizedService = ServiceValue;
export type NormalizedServiceType = ServiceTypeValue;

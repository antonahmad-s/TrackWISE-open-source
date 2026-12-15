import { format, formatDistanceToNow } from 'date-fns';

const hasTimezone = (value: string) => /([zZ]|[+-]\d{2}:?\d{2})$/.test(value.trim());

export const parseAPIDate = (value: unknown): Date | null => {
  if (!value) return null;
  if (value instanceof Date) {
    return isNaN(value.getTime()) ? null : value;
  }

  const str = String(value).trim();
  if (!str) return null;

  // If the string has no timezone info, treat it as UTC to avoid -7h drift
  const normalized = hasTimezone(str) ? str : `${str}Z`;

  const date = new Date(normalized);
  if (!isNaN(date.getTime())) return date;

  const fallback = new Date(str);
  return isNaN(fallback.getTime()) ? null : fallback;
};

export const formatDistanceFromNow = (
  value: unknown,
  options: { addSuffix?: boolean } = { addSuffix: true }
): string => {
  const date = parseAPIDate(value);
  if (!date) return 'Invalid date';
  return formatDistanceToNow(date, { addSuffix: true, ...options });
};

export const formatDateTime = (value: unknown, dateFormat = 'MMM d, yyyy HH:mm'): string => {
  const date = parseAPIDate(value);
  if (!date) return 'Invalid date';
  return format(date, dateFormat);
};

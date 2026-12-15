/**
 * Spacing System Helpers
 *
 * Helper functions to apply spacing tokens in components.
 * Converts spacing tokens to Tailwind classes for runtime use.
 */

import { SPACING, COMPONENT_SPACING } from './spacing';

/**
 * Convert spacing token to Tailwind gap class
 */
export const getGapClass = (size: keyof typeof SPACING): string => {
  const sizeMap: Record<keyof typeof SPACING, string> = {
    xs: 'gap-1', // 4px
    sm: 'gap-2', // 8px
    md: 'gap-3', // 12px
    lg: 'gap-4', // 16px
    xl: 'gap-6', // 24px
    '2xl': 'gap-8', // 32px
    '3xl': 'gap-12', // 48px
  };
  return sizeMap[size];
};

/**
 * Convert spacing token to Tailwind space-y class
 */
export const getSpaceYClass = (size: keyof typeof SPACING): string => {
  const sizeMap: Record<keyof typeof SPACING, string> = {
    xs: 'space-y-1', // 4px
    sm: 'space-y-2', // 8px
    md: 'space-y-3', // 12px
    lg: 'space-y-4', // 16px
    xl: 'space-y-6', // 24px
    '2xl': 'space-y-8', // 32px
    '3xl': 'space-y-12', // 48px
  };
  return sizeMap[size];
};

/**
 * Convert spacing token to Tailwind padding class
 */
export const getPaddingClass = (size: keyof typeof SPACING): string => {
  const sizeMap: Record<keyof typeof SPACING, string> = {
    xs: 'p-1', // 4px
    sm: 'p-2', // 8px
    md: 'p-3', // 12px
    lg: 'p-4', // 16px
    xl: 'p-6', // 24px
    '2xl': 'p-8', // 32px
    '3xl': 'p-12', // 48px
  };
  return sizeMap[size];
};

/**
 * Preset component spacing classes
 */
export const COMPONENT_CLASSES = {
  // Card spacing - p-6 for content, gap-4 for elements
  card: {
    container: 'p-6',
    header: 'p-4',
    content: 'space-y-4',
    footer: 'p-6 pt-0',
  },

  // Form spacing - space-y-4 for fields, gap-2 for labels
  form: {
    container: 'space-y-4',
    field: 'space-y-2',
    section: 'space-y-6',
    row: 'gap-4',
  },

  // Button spacing - gap-2 for icon + text
  button: {
    gap: 'gap-2',
  },

  // Table spacing
  table: {
    cell: 'p-4',
    row: 'gap-2',
  },

  // Layout spacing - space-y-6 for sections
  layout: {
    section: 'space-y-6',
    page: 'space-y-8',
  },

  // Grid spacing - gap-4 for default grid
  grid: {
    default: 'gap-4',
    tight: 'gap-3',
    loose: 'gap-6',
  },
} as const;

export type ComponentType = keyof typeof COMPONENT_CLASSES;
export type ComponentPart<T extends ComponentType> =
  keyof (typeof COMPONENT_CLASSES)[T];

/**
 * Get component spacing class
 */
export function getComponentClass<T extends ComponentType>(
  component: T,
  part: ComponentPart<T>
): string {
  return COMPONENT_CLASSES[component][
    part as keyof (typeof COMPONENT_CLASSES)[T]
  ] as string;
}

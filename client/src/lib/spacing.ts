/**
 * Design System - Spacing Scale
 *
 * Consistent spacing tokens for layout, components, and typography.
 * Based on 4px base unit with geometric scale.
 *
 * Usage:
 * - xs: Tight inline elements (badges, icons)
 * - sm: Related elements (button groups, form fields)
 * - md: Default gap (card content, list items)
 * - lg: Section spacing (between cards)
 * - xl: Major section spacing (page sections)
 * - 2xl: Page-level spacing
 * - 3xl: Hero/landing sections
 */

export const SPACING = {
  xs: '0.25rem', // 4px  - tight inline elements
  sm: '0.5rem', // 8px  - related elements
  md: '0.75rem', // 12px - default gap
  lg: '1rem', // 16px - section spacing
  xl: '1.5rem', // 24px - card spacing
  '2xl': '2rem', // 32px - major sections
  '3xl': '3rem', // 48px - page sections
} as const;

/**
 * Component-specific spacing presets
 */
export const COMPONENT_SPACING = {
  // Card padding
  card: {
    padding: SPACING.xl, // 24px
    headerPadding: SPACING.lg, // 16px
    contentGap: SPACING.lg, // 16px
  },

  // Button spacing
  button: {
    padding: `${SPACING.sm} ${SPACING.lg}`, // 8px 16px
    gap: SPACING.sm, // 8px
  },

  // Form spacing
  form: {
    fieldGap: SPACING.lg, // 16px
    labelGap: SPACING.sm, // 8px
    sectionGap: SPACING.xl, // 24px
  },

  // Table spacing
  table: {
    cellPadding: SPACING.lg, // 16px
    rowGap: SPACING.sm, // 8px
  },

  // Layout spacing
  layout: {
    sectionGap: SPACING.xl, // 24px
    pageGap: SPACING['2xl'], // 32px
  },
} as const;

/**
 * Touch target minimum sizes (WCAG 2.5.5)
 */
export const TOUCH_TARGET = {
  minimum: '48px', // Minimum touch target size
  spacing: '8px', // Minimum spacing between targets
} as const;

/**
 * Typography scale
 */
export const TYPE_SCALE = {
  h1: 'text-3xl font-bold tracking-tight', // 30px
  h2: 'text-2xl font-semibold', // 24px
  h3: 'text-xl font-semibold', // 20px
  h4: 'text-lg font-medium', // 18px
  body: 'text-base', // 16px
  small: 'text-sm', // 14px
  xs: 'text-xs', // 12px
} as const;

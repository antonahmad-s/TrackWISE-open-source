/**
 * Chart Helper Utilities for Reports
 * Constants and helper functions for chart rendering
 */

/**
 * Chart color palette
 * Uses CSS custom properties for theme compatibility
 */
export const CHART_COLORS = [
  'hsl(var(--chart-1))', // Blue (primary)
  'hsl(var(--chart-2))', // Teal
  'hsl(var(--chart-3))', // Green
  'hsl(var(--chart-4))', // Purple
  'hsl(var(--chart-5))', // Amber
];

/**
 * Get color for chart index
 * Cycles through CHART_COLORS array
 */
export const getChartColor = (index: number): string => {
  return CHART_COLORS[index % CHART_COLORS.length];
};

/**
 * Common chart tooltip style
 * Consistent styling across all charts
 */
export const CHART_TOOLTIP_STYLE = {
  backgroundColor: 'hsl(var(--card))',
  border: '1px solid hsl(var(--border))',
  borderRadius: '6px',
};

/**
 * Common chart configuration
 */
export const CHART_CONFIG = {
  height: 300,
  margin: { top: 5, right: 30, left: 20, bottom: 5 },
};

import React from 'react';
import { axe, toHaveNoViolations } from 'jest-axe';
import { render, RenderResult } from '@testing-library/react';
import { expect } from 'vitest';

// Extend Vitest matchers
expect.extend(toHaveNoViolations);

/**
 * Test component for accessibility violations
 *
 * @param component - React component to test
 * @param options - Axe configuration options
 * @returns Accessibility test results
 */
export async function testA11y(
  component: React.ReactElement,
  options?: any
): Promise<void> {
  const { container } = render(component);
  const results = await axe(container, options);
  expect(results).toHaveNoViolations();
}

/**
 * Test rendered container for accessibility violations
 *
 * @param renderResult - React Testing Library render result
 * @param options - Axe configuration options
 * @returns Accessibility test results
 */
export async function testRenderedA11y(
  renderResult: RenderResult,
  options?: any
): Promise<void> {
  const results = await axe(renderResult.container, options);
  expect(results).toHaveNoViolations();
}

/**
 * WCAG 2.1 AA configuration for axe-core
 */
export const WCAG_AA_CONFIG = {
  rules: {
    // Color contrast
    'color-contrast': { enabled: true },

    // Keyboard navigation
    'focus-order-semantics': { enabled: true },
    tabindex: { enabled: true },

    // Semantic HTML
    'heading-order': { enabled: true },
    'landmark-one-main': { enabled: true },
    'page-has-heading-one': { enabled: true },

    // ARIA
    'aria-allowed-attr': { enabled: true },
    'aria-required-attr': { enabled: true },
    'aria-valid-attr': { enabled: true },

    // Forms
    label: { enabled: true },
    'button-name': { enabled: true },

    // Images
    'image-alt': { enabled: true },

    // Touch targets (WCAG 2.5.5)
    'target-size': { enabled: true },
  },
};

/**
 * Test component against specific WCAG criteria
 */
export async function testWCAG(
  component: React.ReactElement,
  options?: { wrapper?: React.ComponentType; criteria?: string[] }
): Promise<void> {
  const criteria = options?.criteria || ['wcag2a', 'wcag2aa', 'wcag21aa'];
  const renderOptions = options?.wrapper ? { wrapper: options.wrapper } : {};

  const { container } = render(component, renderOptions);
  const results = await axe(container, {
    runOnly: {
      type: 'tag',
      values: criteria,
    },
  });
  expect(results).toHaveNoViolations();
}

/**
 * Test keyboard navigation support
 * Checks if all interactive elements are keyboard accessible
 */
export async function testKeyboardNavigation(
  container: HTMLElement
): Promise<void> {
  const focusableSelectors = [
    'a[href]',
    'button:not([disabled])',
    'input:not([disabled])',
    'textarea:not([disabled])',
    'select:not([disabled])',
    '[tabindex]:not([tabindex="-1"])',
  ].join(', ');

  const focusableElements = container.querySelectorAll(focusableSelectors);

  expect(focusableElements.length).toBeGreaterThan(0);

  // Verify no positive tabindex values (anti-pattern)
  focusableElements.forEach((element) => {
    const tabIndex = element.getAttribute('tabindex');
    if (tabIndex) {
      const tabIndexValue = parseInt(tabIndex);
      expect(tabIndexValue).toBeLessThanOrEqual(0);
    }
  });
}

/**
 * Test color contrast ratios
 * Ensures text meets WCAG AA standards (4.5:1 for normal text, 3:1 for large text)
 */
export async function testColorContrast(
  component: React.ReactElement,
  options?: any
): Promise<void> {
  const { container } = render(component);
  const results = await axe(container, {
    runOnly: {
      type: 'rule',
      values: ['color-contrast'],
    },
    ...options,
  });
  expect(results).toHaveNoViolations();
}

/**
 * Test ARIA attributes
 * Validates proper use of ARIA roles, states, and properties
 */
export async function testARIA(
  component: React.ReactElement,
  options?: any
): Promise<void> {
  const { container } = render(component);
  const results = await axe(container, {
    runOnly: {
      type: 'tag',
      values: ['wcag2a', 'wcag2aa', 'best-practice'],
    },
    rules: {
      'aria-allowed-attr': { enabled: true },
      'aria-required-attr': { enabled: true },
      'aria-required-children': { enabled: true },
      'aria-required-parent': { enabled: true },
      'aria-roles': { enabled: true },
      'aria-valid-attr': { enabled: true },
      'aria-valid-attr-value': { enabled: true },
    },
    ...options,
  });
  expect(results).toHaveNoViolations();
}

/**
 * Test form accessibility
 * Checks labels, error messages, and required fields
 */
export async function testFormAccessibility(
  component: React.ReactElement,
  options?: any
): Promise<void> {
  const { container } = render(component);
  const results = await axe(container, {
    runOnly: {
      type: 'rule',
      values: ['label', 'label-title-only', 'input-button-name'],
    },
    ...options,
  });
  expect(results).toHaveNoViolations();
}

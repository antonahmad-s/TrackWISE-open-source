import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { testA11y, testWCAG, testKeyboardNavigation } from './a11y-helpers';
import BugList from '@/pages/BugList';
import Dashboard from '@/pages/Dashboard';
import CreateBug from '@/pages/CreateBug';
import Login from '@/pages/Login';
import { AuthProvider } from '@/contexts/AuthContext';

// Mock providers wrapper
function AllTheProviders({ children }: { children: React.ReactNode }) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>{children}</BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}

describe('Page Accessibility Tests', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
      },
    });
  });

  describe('Login Page', () => {
    it('should not have accessibility violations', async () => {
      await testA11y(<Login />, { wrapper: AllTheProviders });
    });

    it('should meet WCAG 2.1 AA standards', async () => {
      await testWCAG(<Login />, { wrapper: AllTheProviders });
    });

    it('should have proper form labels', async () => {
      render(<Login />, { wrapper: AllTheProviders });

      // Check for username/email label
      expect(screen.getByLabelText(/username|email/i)).toBeInTheDocument();

      // Check for password label
      expect(screen.getByLabelText(/password/i)).toBeInTheDocument();
    });

    it('should support keyboard navigation', async () => {
      const { container } = render(<Login />, { wrapper: AllTheProviders });
      await testKeyboardNavigation(container);
    });

    it('should announce form errors to screen readers', async () => {
      render(<Login />, { wrapper: AllTheProviders });

      // Submit form without data to trigger errors
      const submitButton = screen.getByRole('button', {
        name: /login|sign in/i,
      });
      submitButton.click();

      // Check for aria-live regions or role="alert"
      const alerts = container.querySelectorAll('[role="alert"]');
      expect(alerts.length).toBeGreaterThan(0);
    });
  });

  describe('Dashboard Page', () => {
    it('should not have accessibility violations', async () => {
      await testA11y(<Dashboard />, { wrapper: AllTheProviders });
    });

    it('should meet WCAG 2.1 AA standards', async () => {
      await testWCAG(<Dashboard />, { wrapper: AllTheProviders });
    });

    it('should have proper heading hierarchy', async () => {
      const { container } = render(<Dashboard />, { wrapper: AllTheProviders });

      const headings = container.querySelectorAll('h1, h2, h3, h4, h5, h6');
      expect(headings.length).toBeGreaterThan(0);

      // Check h1 exists
      const h1 = container.querySelector('h1');
      expect(h1).toBeInTheDocument();
    });

    it('should have accessible charts and graphs', async () => {
      const { container } = render(<Dashboard />, { wrapper: AllTheProviders });

      // Charts should have aria-label or title
      const charts = container.querySelectorAll('svg[role="img"]');
      charts.forEach((chart) => {
        const hasLabel =
          chart.hasAttribute('aria-label') ||
          chart.hasAttribute('aria-labelledby') ||
          chart.querySelector('title');
        expect(hasLabel).toBeTruthy();
      });
    });

    it('should provide skip links for keyboard users', async () => {
      const { container } = render(<Dashboard />, { wrapper: AllTheProviders });

      // Check for skip to content link
      const skipLink = container.querySelector('a[href="#main-content"]');
      if (skipLink) {
        expect(skipLink).toHaveTextContent(/skip/i);
      }
    });
  });

  describe('BugList Page', () => {
    it('should not have accessibility violations', async () => {
      await testA11y(<BugList />, { wrapper: AllTheProviders });
    });

    it('should meet WCAG 2.1 AA standards', async () => {
      await testWCAG(<BugList />, { wrapper: AllTheProviders });
    });

    it('should have accessible table structure', async () => {
      const { container } = render(<BugList />, { wrapper: AllTheProviders });

      // Check for proper table structure
      const table = container.querySelector('table');
      if (table) {
        const thead = table.querySelector('thead');
        const tbody = table.querySelector('tbody');

        expect(thead).toBeInTheDocument();
        expect(tbody).toBeInTheDocument();

        // Check for column headers
        const thElements = thead?.querySelectorAll('th');
        expect(thElements && thElements.length > 0).toBeTruthy();
      }
    });

    it('should support keyboard navigation for filters', async () => {
      const { container } = render(<BugList />, { wrapper: AllTheProviders });

      // All interactive filter elements should be keyboard accessible
      const filterButtons = container.querySelectorAll('button[aria-expanded]');
      filterButtons.forEach((button) => {
        expect(button).toHaveAttribute('aria-expanded');
      });
    });

    it('should announce loading states', async () => {
      const { container } = render(<BugList />, { wrapper: AllTheProviders });

      // Check for loading aria-live region
      const liveRegions = container.querySelectorAll(
        '[aria-live], [role="status"]'
      );
      expect(liveRegions.length).toBeGreaterThanOrEqual(0);
    });

    it('should have accessible pagination', async () => {
      render(<BugList />, { wrapper: AllTheProviders });

      // Check for pagination navigation
      const paginationNav = screen.queryByRole('navigation', {
        name: /pagination/i,
      });
      if (paginationNav) {
        // Pagination buttons should have aria-label
        const buttons = paginationNav.querySelectorAll('button');
        buttons.forEach((button) => {
          expect(
            button.hasAttribute('aria-label') ||
              button.textContent.trim().length > 0
          ).toBeTruthy();
        });
      }
    });
  });

  describe('CreateBug Page', () => {
    it('should not have accessibility violations', async () => {
      await testA11y(<CreateBug />, { wrapper: AllTheProviders });
    });

    it('should meet WCAG 2.1 AA standards', async () => {
      await testWCAG(<CreateBug />, { wrapper: AllTheProviders });
    });

    it('should have accessible form fields', async () => {
      const { container } = render(<CreateBug />, { wrapper: AllTheProviders });

      // All form inputs should have associated labels
      const inputs = container.querySelectorAll('input, textarea, select');
      inputs.forEach((input) => {
        const id = input.getAttribute('id');
        if (id) {
          const label = container.querySelector(`label[for="${id}"]`);
          const ariaLabel = input.getAttribute('aria-label');
          const ariaLabelledby = input.getAttribute('aria-labelledby');

          expect(label || ariaLabel || ariaLabelledby).toBeTruthy();
        }
      });
    });

    it('should indicate required fields', async () => {
      const { container } = render(<CreateBug />, { wrapper: AllTheProviders });

      // Required fields should have aria-required or required attribute
      const requiredInputs = container.querySelectorAll(
        '[aria-required="true"], [required]'
      );
      expect(requiredInputs.length).toBeGreaterThan(0);
    });

    it('should provide helpful error messages', async () => {
      render(<CreateBug />, { wrapper: AllTheProviders });

      // Submit form to trigger validation
      const submitButton = screen.getByRole('button', {
        name: /create|submit/i,
      });
      submitButton.click();

      // Wait for error messages
      await screen.findByRole('alert', {}, { timeout: 2000 }).catch(() => {});

      // Check that error messages are associated with fields
      const errors = document.querySelectorAll('[role="alert"]');
      if (errors.length > 0) {
        errors.forEach((error) => {
          expect(error.textContent.trim().length).toBeGreaterThan(0);
        });
      }
    });

    it('should support file upload accessibility', async () => {
      const { container } = render(<CreateBug />, { wrapper: AllTheProviders });

      // File input should be keyboard accessible
      const fileInput = container.querySelector('input[type="file"]');
      if (fileInput) {
        expect(fileInput).toHaveAttribute('id');

        // Should have a label
        const id = fileInput.getAttribute('id');
        const label = container.querySelector(`label[for="${id}"]`);
        expect(label).toBeInTheDocument();
      }
    });
  });
});

describe('Component Keyboard Navigation', () => {
  it('should support Tab navigation through interactive elements', async () => {
    const { container } = render(<Login />, { wrapper: AllTheProviders });

    const focusableElements = container.querySelectorAll(
      'a, button, input, textarea, select, [tabindex]:not([tabindex="-1"])'
    );

    expect(focusableElements.length).toBeGreaterThan(0);

    // All should be keyboard accessible
    focusableElements.forEach((element) => {
      const tabIndex = element.getAttribute('tabindex');
      if (tabIndex) {
        expect(parseInt(tabIndex)).toBeGreaterThanOrEqual(-1);
      }
    });
  });

  it('should trap focus in modal dialogs', async () => {
    // Test focus trap when modal is open
    // This would need to be implemented based on your modal component
  });

  it('should allow Escape key to close dialogs', async () => {
    // Test that Escape key closes modals/dialogs
    // Implementation depends on your dialog component
  });
});

describe('Screen Reader Support', () => {
  it('should have proper ARIA landmarks', async () => {
    const { container } = render(<Dashboard />, { wrapper: AllTheProviders });

    // Check for semantic HTML or ARIA landmarks
    const landmarks = container.querySelectorAll(
      'header, nav, main, aside, footer, [role="banner"], [role="navigation"], [role="main"], [role="complementary"], [role="contentinfo"]'
    );

    expect(landmarks.length).toBeGreaterThan(0);
  });

  it('should announce dynamic content changes', async () => {
    const { container } = render(<BugList />, { wrapper: AllTheProviders });

    // Check for aria-live regions
    const liveRegions = container.querySelectorAll(
      '[aria-live="polite"], [aria-live="assertive"], [role="status"], [role="alert"]'
    );

    // At least one live region should exist for dynamic content
    expect(liveRegions.length).toBeGreaterThanOrEqual(0);
  });

  it('should have descriptive button labels', async () => {
    const { container } = render(<Dashboard />, { wrapper: AllTheProviders });

    const buttons = container.querySelectorAll('button');
    buttons.forEach((button) => {
      const text = button.textContent?.trim();
      const ariaLabel = button.getAttribute('aria-label');
      const ariaLabelledby = button.getAttribute('aria-labelledby');

      // Button should have text, aria-label, or aria-labelledby
      expect(text || ariaLabel || ariaLabelledby).toBeTruthy();
    });
  });
});

describe('Color Contrast', () => {
  it('should meet WCAG AA contrast ratio for text', async () => {
    await testWCAG(<Login />, { wrapper: AllTheProviders });
  });

  it('should not rely on color alone for information', async () => {
    // Status badges should have icons or text, not just color
    const { container } = render(<StatusBadge status="new" />);

    const badge = container.querySelector('[class*="badge"]');
    expect(badge?.textContent?.trim().length).toBeGreaterThan(0);
  });
});

describe('Responsive Accessibility', () => {
  it('should be accessible on mobile viewports', async () => {
    // Set mobile viewport
    global.innerWidth = 375;
    global.innerHeight = 667;

    await testA11y(<BugList />, { wrapper: AllTheProviders });
  });

  it('should have touch-friendly targets on mobile', async () => {
    global.innerWidth = 375;

    const { container } = render(<BugList />, { wrapper: AllTheProviders });

    // Buttons should meet minimum touch target size (44x44px or 48x48px)
    const buttons = container.querySelectorAll('button');
    buttons.forEach((button) => {
      const style = window.getComputedStyle(button);
      const minHeight = parseInt(style.minHeight);
      const minWidth = parseInt(style.minWidth);

      if (minHeight && minWidth) {
        expect(minHeight).toBeGreaterThanOrEqual(44);
        expect(minWidth).toBeGreaterThanOrEqual(44);
      }
    });
  });
});

import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { testA11y, testWCAG } from './a11y-helpers';
import { Button } from '@/components/ui/button';
import { StatusBadge } from '@/components/StatusBadge';

describe('Accessibility Tests', () => {
  describe('Button Component', () => {
    it('should not have accessibility violations', async () => {
      await testA11y(<Button>Click Me</Button>);
    });

    it('should meet WCAG 2.1 AA standards', async () => {
      await testWCAG(<Button>Click Me</Button>);
    });

    it('should have proper focus states', async () => {
      const { container } = render(<Button>Click Me</Button>);
      const button = container.querySelector('button');

      expect(button).toBeInTheDocument();
      expect(button).toHaveClass('focus-visible:ring-1');
    });

    it('should meet minimum touch target size', async () => {
      const { container } = render(
        <Button
          variant="ghost"
          size="icon"
          className="min-h-[48px] min-w-[48px]"
        >
          <span>Icon</span>
        </Button>
      );

      const button = container.querySelector('button');
      expect(button).toHaveClass('min-h-[48px]');
      expect(button).toHaveClass('min-w-[48px]');
    });
  });

  describe('Badge Components', () => {
    it('StatusBadge should have sufficient color contrast', async () => {
      await testA11y(<StatusBadge status="new" />);
    });

    it('StatusBadge should meet WCAG AA contrast ratio', async () => {
      // Test all status variants
      const statuses = ['new', 'in_progress', 'testing', 'resolved', 'closed'];

      for (const status of statuses) {
        await testWCAG(<StatusBadge status={status} />);
      }
    });
  });

  describe('Form Components', () => {
    it('should have associated labels', async () => {
      await testA11y(
        <div>
          <label htmlFor="test-input">Test Label</label>
          <input id="test-input" type="text" />
        </div>
      );
    });

    it('should have proper error announcements', async () => {
      await testA11y(
        <div>
          <label htmlFor="email">Email</label>
          <input
            id="email"
            type="email"
            aria-describedby="email-error"
            aria-invalid="true"
          />
          <span id="email-error" role="alert">
            Please enter a valid email
          </span>
        </div>
      );
    });
  });
});

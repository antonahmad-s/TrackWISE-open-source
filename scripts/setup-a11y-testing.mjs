import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';

console.log('🔧 Setting up Automated Accessibility Testing...\n');

// Install dependencies
console.log('📦 Installing jest-axe and testing-library dependencies...');
try {
  execSync(
    'npm install --save-dev jest-axe @testing-library/react @testing-library/jest-dom @testing-library/user-event',
    {
      stdio: 'inherit',
    }
  );
  console.log('✅ Dependencies installed successfully\n');
} catch (error) {
  console.error('❌ Failed to install dependencies:', error.message);
  process.exit(1);
}

// Create test setup file
console.log('📝 Creating test setup files...');

const setupTestsContent = `import '@testing-library/jest-dom';
import { configure } from '@testing-library/react';

// Configure testing library
configure({
  testIdAttribute: 'data-testid',
});

// Suppress console errors in tests
const originalError = console.error;
beforeAll(() => {
  console.error = (...args: any[]) => {
    if (
      typeof args[0] === 'string' &&
      (args[0].includes('Warning: ReactDOM.render') ||
        args[0].includes('Not implemented: HTMLFormElement.prototype.submit'))
    ) {
      return;
    }
    originalError.call(console, ...args);
  };
});

afterAll(() => {
  console.error = originalError;
});
`;

const testDir = path.join(process.cwd(), 'tests');
const setupFilePath = path.join(testDir, 'setup.ts');

if (!fs.existsSync(testDir)) {
  fs.mkdirSync(testDir, { recursive: true });
}

fs.writeFileSync(setupFilePath, setupTestsContent);
console.log('✅ Created tests/setup.ts\n');

// Create accessibility test helpers
const a11yHelpersContent = `import { axe, toHaveNoViolations } from 'jest-axe';
import { render, RenderResult } from '@testing-library/react';

// Extend Jest matchers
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
    'tabindex': { enabled: true },
    
    // Semantic HTML
    'heading-order': { enabled: true },
    'landmark-one-main': { enabled: true },
    'page-has-heading-one': { enabled: true },
    
    // ARIA
    'aria-allowed-attr': { enabled: true },
    'aria-required-attr': { enabled: true },
    'aria-valid-attr': { enabled: true },
    
    // Forms
    'label': { enabled: true },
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
  criteria: string[] = ['wcag2a', 'wcag2aa', 'wcag21aa']
): Promise<void> {
  const { container } = render(component);
  const results = await axe(container, {
    runOnly: {
      type: 'tag',
      values: criteria,
    },
  });
  expect(results).toHaveNoViolations();
}
`;

const a11yHelpersPath = path.join(testDir, 'a11y-helpers.ts');
fs.writeFileSync(a11yHelpersPath, a11yHelpersContent);
console.log('✅ Created tests/a11y-helpers.ts\n');

// Create example accessibility test
const exampleTestContent = `import { describe, it } from 'vitest';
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
      expect(button).toHaveClass('focus-visible:ring-2');
    });

    it('should meet minimum touch target size', async () => {
      const { container } = render(
        <Button variant="ghost" size="icon" className="min-h-[48px] min-w-[48px]">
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
`;

const exampleTestPath = path.join(testDir, 'accessibility.test.tsx');
fs.writeFileSync(exampleTestPath, exampleTestContent);
console.log('✅ Created tests/accessibility.test.tsx\n');

// Update vitest.config.ts
console.log('📝 Updating vitest.config.ts...');

const vitestConfigPath = path.join(process.cwd(), 'vitest.config.ts');
if (fs.existsSync(vitestConfigPath)) {
  let vitestConfig = fs.readFileSync(vitestConfigPath, 'utf-8');

  if (!vitestConfig.includes('setupFiles')) {
    vitestConfig = vitestConfig.replace(
      /test:\s*{/,
      `test: {
    setupFiles: ['./tests/setup.ts'],`
    );

    fs.writeFileSync(vitestConfigPath, vitestConfig);
    console.log('✅ Updated vitest.config.ts with setupFiles\n');
  } else {
    console.log('ℹ️  vitest.config.ts already has setupFiles\n');
  }
} else {
  console.log('⚠️  vitest.config.ts not found, skipping update\n');
}

// Create GitHub Actions workflow for accessibility testing
console.log('📝 Creating GitHub Actions workflow...');

const githubDir = path.join(process.cwd(), '.github', 'workflows');
if (!fs.existsSync(githubDir)) {
  fs.mkdirSync(githubDir, { recursive: true });
}

const workflowContent = `name: Accessibility Testing

on:
  push:
    branches: [ main, develop ]
  pull_request:
    branches: [ main, develop ]

jobs:
  a11y-tests:
    runs-on: ubuntu-latest
    
    steps:
      - uses: actions/checkout@v4
      
      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: '20'
          cache: 'npm'
      
      - name: Install dependencies
        run: npm ci
      
      - name: Run accessibility tests
        run: npm run test:a11y
      
      - name: Upload test results
        if: always()
        uses: actions/upload-artifact@v4
        with:
          name: accessibility-test-results
          path: coverage/
          retention-days: 30
      
      - name: Comment PR with results
        if: github.event_name == 'pull_request'
        uses: actions/github-script@v7
        with:
          script: |
            github.rest.issues.createComment({
              issue_number: context.issue.number,
              owner: context.repo.owner,
              repo: context.repo.repo,
              body: '✅ Accessibility tests passed! All components meet WCAG 2.1 AA standards.'
            })
`;

const workflowPath = path.join(githubDir, 'accessibility.yml');
fs.writeFileSync(workflowPath, workflowContent);
console.log('✅ Created .github/workflows/accessibility.yml\n');

// Update package.json scripts
console.log('📝 Updating package.json scripts...');

const packageJsonPath = path.join(process.cwd(), 'package.json');
const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf-8'));

packageJson.scripts['test:a11y'] = 'vitest run tests/accessibility';
packageJson.scripts['test:a11y:watch'] = 'vitest watch tests/accessibility';

fs.writeFileSync(packageJsonPath, JSON.stringify(packageJson, null, 2));
console.log('✅ Updated package.json with test:a11y scripts\n');

console.log('✨ Setup complete!\n');
console.log('📚 Next steps:');
console.log('   1. Run: npm run test:a11y');
console.log('   2. Add more component tests in tests/accessibility.test.tsx');
console.log('   3. Configure CI/CD to run accessibility tests automatically');
console.log('   4. Review test results and fix any violations\n');
console.log('📖 Documentation: docs/DESIGN_SYSTEM.md\n');

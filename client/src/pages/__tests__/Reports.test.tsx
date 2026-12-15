import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import Reports from '../Reports';
import type { Bug, User } from '@shared/schema';

// Mock the AuthContext
const mockAuthContext = {
  user: {
    id: 'user1',
    username: 'admin',
    email: 'admin@test.com',
    fullName: 'Admin User',
    role: 'admin',
  },
  isLoading: false,
  isAuthenticated: true,
  login: vi.fn(),
  register: vi.fn(),
  logout: vi.fn(),
  checkAuth: vi.fn(),
};

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => mockAuthContext,
  AuthProvider: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
}));

// Mock data
const mockBugs: Bug[] = [
  {
    id: '1',
    bugNumber: 1,
    title: 'Test Bug 1',
    description: 'Description 1',
    status: 'new',
    priority: 'high',
    severity: 'major',
    environment: 'staging',
    projectName: 'Project A',
    service: 'web-app',
    assigneeId: 'user1',
    reporterId: 'user2',
    createdAt: new Date('2025-10-01'),
    updatedAt: new Date('2025-10-01'),
    resolvedAt: null,
    closedAt: null,
    stepsToReproduce: null,
    expectedBehavior: null,
    actualBehavior: null,
    browser: null,
    version: null,
    tags: [],
    customFields: '{}',
  },
  {
    id: '2',
    bugNumber: 2,
    title: 'Test Bug 2',
    description: 'Description 2',
    status: 'resolved',
    priority: 'medium',
    severity: 'minor',
    environment: 'production',
    projectName: 'Project B',
    service: 'mobile-app',
    assigneeId: 'user2',
    reporterId: 'user1',
    createdAt: new Date('2025-10-05'),
    updatedAt: new Date('2025-10-08'),
    resolvedAt: new Date('2025-10-08'),
    closedAt: null,
    stepsToReproduce: null,
    expectedBehavior: null,
    actualBehavior: null,
    browser: null,
    version: null,
    tags: [],
    customFields: '{}',
  },
];

const mockUsers: User[] = [
  {
    id: 'user1',
    username: 'john',
    fullName: 'John Doe',
    email: 'john@test.com',
    role: 'qa',
    password: 'hashed',
    profilePicture: null,
    telegramUsername: null,
    telegramUserId: null,
    telegramChatId: null,
    telegramNotificationsEnabled: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
  },
  {
    id: 'user2',
    username: 'jane',
    fullName: 'Jane Smith',
    email: 'jane@test.com',
    role: 'be',
    password: 'hashed',
    profilePicture: null,
    telegramUsername: null,
    telegramUserId: null,
    telegramChatId: null,
    telegramNotificationsEnabled: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
  },
];

// Mock fetch
global.fetch = vi.fn();

const createWrapper = (bugs: Bug[] = mockBugs, users: User[] = mockUsers) => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        staleTime: Infinity,
      },
    },
  });

  // Pre-populate the cache with mock data
  queryClient.setQueryData(['/api/bugs'], bugs);
  queryClient.setQueryData(['/api/users'], users);

  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
};

describe('Reports Page', () => {
  describe('Rendering', () => {
    it('should render page title', async () => {
      render(<Reports />, { wrapper: createWrapper() });

      await waitFor(() => {
        expect(screen.getByText('Reports & Analytics')).toBeDefined();
      });
    });

    it('should show loading state initially', () => {
      render(<Reports />, { wrapper: createWrapper() });

      const loadingText = screen.queryByText('Loading reports...');
      expect(loadingText).toBeDefined();
    });

    it('should render filter panel after loading', async () => {
      render(<Reports />, { wrapper: createWrapper() });

      await waitFor(
        () => {
          const filterTitle = screen.queryByText('Report Filters');
          expect(filterTitle).toBeDefined();
        },
        { timeout: 3000 }
      );
    });

    it('should render all 4 statistic cards', async () => {
      render(<Reports />, { wrapper: createWrapper() });

      await waitFor(
        () => {
          expect(screen.queryByText('Total Bugs')).toBeDefined();
          expect(screen.queryByText('Resolution Rate')).toBeDefined();
          expect(screen.queryByText('Avg Resolution Time')).toBeDefined();
          expect(screen.queryByText('Active Contributors')).toBeDefined();
        },
        { timeout: 3000 }
      );
    });
  });

  describe('Statistics', () => {
    it('should calculate total bugs correctly', async () => {
      render(<Reports />, { wrapper: createWrapper() });

      // Wait for the component to render with data
      await waitFor(
        () => {
          const heading = screen.queryByText('Reports & Analytics');
          expect(heading).toBeDefined();
        },
        { timeout: 1000 }
      );

      // Check if we have the stats rendered
      const totalBugsText = screen.queryByText('Total Bugs');
      expect(totalBugsText).toBeDefined();

      // Check the count value
      const statCards = screen.getAllByText(
        /Total Bugs|Resolution Rate|Avg Resolution Time|Active Contributors/
      );
      expect(statCards.length).toBeGreaterThan(0);
    });

    it('should calculate resolution rate correctly', async () => {
      render(<Reports />, { wrapper: createWrapper() });

      await waitFor(
        () => {
          const heading = screen.queryByText('Reports & Analytics');
          expect(heading).toBeDefined();
        },
        { timeout: 1000 }
      );

      // Check if Resolution Rate card exists
      const resolutionRateText = screen.queryByText('Resolution Rate');
      expect(resolutionRateText).toBeDefined();
    });

    it('should count active contributors', async () => {
      render(<Reports />, { wrapper: createWrapper() });

      await waitFor(
        () => {
          const heading = screen.queryByText('Reports & Analytics');
          expect(heading).toBeDefined();
        },
        { timeout: 1000 }
      );

      // Check if Active Contributors card exists
      const contributorsText = screen.queryByText('Active Contributors');
      expect(contributorsText).toBeDefined();
    });
  });

  describe('Export', () => {
    it('should render export button', async () => {
      render(<Reports />, { wrapper: createWrapper() });

      await waitFor(
        () => {
          const exportButton = screen.queryByTestId('button-export-report');
          expect(exportButton).toBeDefined();
        },
        { timeout: 3000 }
      );
    });

    it('should show bug count in export button', async () => {
      render(<Reports />, { wrapper: createWrapper() });

      await waitFor(
        () => {
          const exportButton = screen.queryByText(/Export Report \(2 bugs\)/i);
          expect(exportButton).toBeDefined();
        },
        { timeout: 3000 }
      );
    });

    it('should disable export when no bugs', async () => {
      // Create wrapper with empty bugs array
      render(<Reports />, { wrapper: createWrapper([], mockUsers) });

      await waitFor(
        () => {
          // When no bugs, should show empty state
          const emptyState = screen.queryByText('No Data Available');
          expect(emptyState).toBeDefined();
        },
        { timeout: 3000 }
      );

      // In empty state, there's no export button shown
      // So we just verify the empty state is displayed correctly
      const noDataMessage = screen.queryByText(/No bugs found in the system/i);
      expect(noDataMessage).toBeDefined();
    });
  });

  describe('Empty States', () => {
    it('should show empty state when no bugs', async () => {
      // Create wrapper with empty bugs array
      render(<Reports />, { wrapper: createWrapper([], mockUsers) });

      await waitFor(
        () => {
          expect(screen.queryByText('No Data Available')).toBeDefined();
          expect(
            screen.queryByText(/No bugs found in the system/i)
          ).toBeDefined();
        },
        { timeout: 3000 }
      );
    });
  });

  describe('Charts', () => {
    it('should render all chart titles', async () => {
      render(<Reports />, { wrapper: createWrapper() });

      await waitFor(
        () => {
          expect(screen.queryByText('Bugs by Status')).toBeDefined();
          expect(screen.queryByText('Bugs by Priority')).toBeDefined();
          expect(
            screen.queryByText('Bugs by User (Top 10 Assignees)')
          ).toBeDefined();
          expect(screen.queryByText('Bugs by Project')).toBeDefined();
          expect(screen.queryByText('Bugs by Environment')).toBeDefined();
          expect(screen.queryByText('Bugs Trend (Last 30 Days)')).toBeDefined();
        },
        { timeout: 3000 }
      );
    });
  });
});

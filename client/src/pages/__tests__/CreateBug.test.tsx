// client/src/pages/__tests__/CreateBug.test.tsx
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { FormProvider, useForm } from 'react-hook-form';
import { SWRConfig } from 'swr';
import { vi } from 'vitest';
import CreateBug from '../CreateBug';
import { AuthContext } from '@/contexts/AuthContext';
import { api } from '@/lib/api';
import { useBugFormSubmission } from '@/hooks/useBugFormSubmission';

// Mock dependencies
vi.mock('@/hooks/useCustomParameters');
vi.mock('@/hooks/useBugFormData');
vi.mock('@/hooks/useBugFormSubmission');
vi.mock('@/lib/api');
vi.mock('wouter', () => ({
  useLocation: () => [null, vi.fn()],
}));

const mockUser = {
  id: 'user-1',
  username: 'testuser',
  role: 'ADMIN',
  permissions: ['create', 'read', 'update', 'delete'],
};

const MockAuthProvider = ({ children }: { children: React.ReactNode }) => (
  <AuthContext.Provider value={{ user: mockUser, setUser: vi.fn(), isLoading: false }}>
    {children}
  </AuthContext.Provider>
);

const renderCreateBug = () => {
  return render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <MockAuthProvider>
        <CreateBug />
      </MockAuthProvider>
    </SWRConfig>
  );
};

describe('CreateBug Page', () => {
  beforeEach(() => {
    // Reset mocks before each test
    vi.clearAllMocks();

    (api.createBug as jest.Mock).mockResolvedValue({ bugId: 'bug-123' });
    (api.getUsers as jest.Mock).mockResolvedValue({ data: [] });
    (api.getParameterOptions as jest.Mock).mockImplementation((paramName: string) => {
      if (paramName === 'priority') return Promise.resolve({ data: { options: ['High', 'Medium', 'Low'] } });
      if (paramName === 'severity') return Promise.resolve({ data: { options: ['Critical', 'Major', 'Minor'] } });
      if (paramName === 'environment') return Promise.resolve({ data: { options: ['Production', 'Staging'] } });
      if (paramName === 'projectName') return Promise.resolve({ data: { options: ['Project A', 'Project B'] } });
      if (paramName === 'service') return Promise.resolve({ data: { options: ['Service 1', 'Service 2'] } });
      if (paramName === 'browser') return Promise.resolve({ data: { options: ['Chrome', 'Firefox'] } });
      return Promise.resolve({ data: { options: [] } });
    });
    (api.getParameters as jest.Mock).mockResolvedValue({
      data: [
        {
          field: 'serviceType',
          fieldLabel: 'Service Type',
          type: 'select',
          required: 1,
          isActive: 1,
          options: ['Type A', 'Type B'],
          order: 1,
        },
      ],
    });

    (useBugFormSubmission as jest.Mock).mockReturnValue({
      mutate: vi.fn(),
      isPending: false,
    });
  });

  it('should render the form basic fields', () => {
    renderCreateBug();
    expect(screen.getByText('Create Bug Report')).toBeInTheDocument();
    expect(screen.getByLabelText(/Title/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Description/i)).toBeInTheDocument();
  });

  it('should render custom fields like serviceType', async () => {
    renderCreateBug();
    await waitFor(() => {
      expect(screen.getByLabelText(/Service Type/i)).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /Select Service Type/i })).toBeInTheDocument();
  });

  it('should submit the form successfully with all required fields', async () => {
    const mockMutate = vi.fn();
    (useBugFormSubmission as jest.Mock).mockReturnValue({
      mutate: mockMutate,
      isPending: false,
    });

    renderCreateBug();

    // Navigate to the first step
    fireEvent.click(screen.getByRole('button', { name: /next/i })); // Click next to go to Basic Information

    // Fill Basic Information
    fireEvent.change(screen.getByLabelText(/Title/i), {
      target: { value: 'Test Bug Title' },
    });
    fireEvent.change(screen.getByLabelText(/Description/i), {
      target: { value: 'Test Bug Description' },
    });
    fireEvent.change(screen.getByLabelText(/Steps to Reproduce/i), {
      target: { value: 'Test Steps' },
    });
    fireEvent.change(screen.getByLabelText(/Expected Behavior/i), {
      target: { value: 'Test Expected' },
    });
    fireEvent.change(screen.getByLabelText(/Actual Behavior/i), {
      target: { value: 'Test Actual' },
    });

    fireEvent.click(screen.getByRole('button', { name: /next/i })); // Click next to go to Classification

    // Fill Classification
    fireEvent.mouseDown(screen.getByLabelText(/Priority/i));
    fireEvent.click(screen.getByText('High'));

    fireEvent.mouseDown(screen.getByLabelText(/Severity/i));
    fireEvent.click(screen.getByText('Critical'));

    fireEvent.mouseDown(screen.getByLabelText(/Environment/i));
    fireEvent.click(screen.getByText('Production'));

    fireEvent.click(screen.getByRole('button', { name: /next/i })); // Click next to go to Project Details

    // Fill Project Details (including custom field serviceType)
    fireEvent.mouseDown(screen.getByLabelText(/Project Name/i));
    fireEvent.click(screen.getByText('Project A'));

    fireEvent.mouseDown(screen.getByLabelText(/Service/i));
    fireEvent.click(screen.getByText('Service 1'));

    // Custom field serviceType
    await waitFor(() => {
      fireEvent.mouseDown(screen.getByLabelText(/Service Type/i));
    });
    fireEvent.click(screen.getByText('Type A'));

    fireEvent.click(screen.getByRole('button', { name: /Create Bug Report/i }));

    await waitFor(() => {
      expect(mockMutate).toHaveBeenCalledTimes(1);
      expect(mockMutate).toHaveBeenCalledWith(
        expect.objectContaining({
          formData: expect.objectContaining({
            title: 'Test Bug Title',
            description: 'Test Bug Description',
            serviceType: 'Type A', // Ensure custom field is in formData
          }),
        })
      );
    });
  });
});

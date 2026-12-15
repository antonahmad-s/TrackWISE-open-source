import { useEffect, useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useToast } from '@/hooks/use-toast';
import {
  Settings2,
  Plus,
  Pencil,
  Trash2,
  Loader2,
  ListChecks,
  ArrowUp,
  ArrowDown,
  ChevronsUpDown,
  Eye,
  EyeOff,
} from 'lucide-react';
import { DataTablePagination } from '@/components/DataTablePagination';
import { cn } from '@/lib/utils';

interface BugParameter {
  id: string;
  field: string;
  fieldLabel: string;
  type:
    | 'select'
    | 'text'
    | 'textarea'
    | 'multiselect'
    | 'number'
    | 'date'
    | 'datetime';
  options?: string[];
  minValue?: number;
  maxValue?: number;
  required: boolean;
  placeholder?: string;
  helpText?: string;
  order: number;
  isActive?: boolean;
  isSystemField?: boolean;
}

interface ParameterFormData {
  field: string;
  fieldLabel: string;
  type:
    | 'select'
    | 'text'
    | 'textarea'
    | 'multiselect'
    | 'number'
    | 'date'
    | 'datetime';
  options: string;
  minValue: string;
  maxValue: string;
  required: boolean;
  placeholder: string;
  helpText: string;
  order: number;
}

const fieldTypes = [
  { value: 'select', label: 'Dropdown (Select)' },
  { value: 'multiselect', label: 'Multi-Select' },
  { value: 'text', label: 'Text Input' },
  { value: 'textarea', label: 'Text Area' },
  { value: 'number', label: 'Number Input' },
  { value: 'date', label: 'Date Picker' },
  { value: 'datetime', label: 'Date & Time Picker' },
];

// Helper functions for date/timestamp conversion
const dateToTimestamp = (dateString: string): number | undefined => {
  if (!dateString) return undefined;
  const date = new Date(dateString);
  return Math.floor(date.getTime() / 1000);
};

const timestampToDate = (timestamp: number | undefined): string => {
  if (!timestamp) return '';
  const date = new Date(timestamp * 1000);
  return date.toISOString().split('T')[0];
};

const timestampToDatetime = (timestamp: number | undefined): string => {
  if (!timestamp) return '';
  const date = new Date(timestamp * 1000);
  // Format as YYYY-MM-DDTHH:MM for datetime-local input
  return date.toISOString().slice(0, 16);
};

// Mock data - dalam production akan dari API
const mockParameters: BugParameter[] = [
  {
    id: '1',
    field: 'status',
    fieldLabel: 'Status',
    type: 'select',
    options: ['new', 'in-progress', 'resolved', 'closed', 'reopened'],
    required: true,
    order: 1,
  },
  {
    id: '2',
    field: 'priority',
    fieldLabel: 'Priority',
    type: 'select',
    options: ['low', 'medium', 'high', 'critical'],
    required: true,
    order: 2,
  },
  {
    id: '3',
    field: 'severity',
    fieldLabel: 'Severity',
    type: 'select',
    options: ['minor', 'moderate', 'major', 'critical'],
    required: true,
    order: 3,
  },
  {
    id: '4',
    field: 'environment',
    fieldLabel: 'Environment',
    type: 'select',
    options: ['staging', 'uat', 'production'],
    required: true,
    order: 4,
  },
  {
    id: '5',
    field: 'projectName',
    fieldLabel: 'Project Name',
    type: 'select',
    options: [
      'Mobile Banking App',
      'Web Portal',
      'Payment Gateway',
      'Admin Dashboard',
      'Customer Portal',
      'API Services',
      'Mobile iOS App',
      'Mobile Android App',
    ],
    required: true,
    placeholder: 'Select project',
    helpText: 'Choose the project this bug belongs to',
    order: 5,
  },
  {
    id: '6',
    field: 'browser',
    fieldLabel: 'Browser',
    type: 'select',
    options: ['Chrome', 'Firefox', 'Safari', 'Edge', 'Other'],
    required: false,
    order: 6,
  },
];

type SortDirection = 'asc' | 'desc';
type SortKey =
  | 'order'
  | 'field'
  | 'fieldLabel'
  | 'type'
  | 'options'
  | 'required';

export function ParameterManagement() {
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [selectedParameter, setSelectedParameter] =
    useState<BugParameter | null>(null);
  const [formData, setFormData] = useState<ParameterFormData>({
    field: '',
    fieldLabel: '',
    type: 'text',
    options: '',
    minValue: '',
    maxValue: '',
    required: false,
    placeholder: '',
    helpText: '',
    order: 100,
  });
  const [sortConfig, setSortConfig] = useState<{
    key: SortKey;
    direction: SortDirection;
  }>({ key: 'order', direction: 'asc' });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const { toast } = useToast();
  const queryClient = useQueryClient();

  // Fetch ALL parameters (including inactive) for management UI
  const { data: parametersResponse, isLoading } = useQuery({
    queryKey: ['bug-parameters-all'],
    queryFn: () => api.getAllParameters(),
    staleTime: 0,
    refetchOnMount: true,
    refetchOnWindowFocus: true,
  });

  const parameters = parametersResponse?.data || [];

  // Create mutation
  const createMutation = useMutation({
    mutationFn: async (data: any) => {
      console.log('Creating parameter with data:', data);
      const result = await api.createParameter(data);
      console.log('Create parameter result:', result);
      return result;
    },
    onSuccess: (response: any) => {
      console.log('onSuccess called with response:', response);
      queryClient.invalidateQueries({ queryKey: ['bug-parameters-all'] });
      queryClient.invalidateQueries({ queryKey: ['bug-parameters'] });

      // Check if this was a reactivation
      const isReactivation =
        response?.message?.includes('reactivated') ||
        response?.data?.message?.includes('reactivated');

      toast({
        title: 'Success',
        description: isReactivation
          ? 'Parameter reactivated successfully'
          : 'Parameter created successfully',
      });
      setIsCreateDialogOpen(false);
      resetForm();
    },
    onError: (error: any) => {
      console.error('onError called with error:', error);
      // Extract error message from response
      const errorMessage =
        error.message ||
        error.response?.data?.message ||
        'Failed to create parameter';

      toast({
        title: 'Error',
        description: errorMessage,
        variant: 'destructive',
      });
    },
  });

  // Update mutation
  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: any }) =>
      api.updateParameter(id, data),
    onSuccess: async () => {
      // Invalidate all related queries
      await queryClient.invalidateQueries({ queryKey: ['bug-parameters-all'] });
      await queryClient.invalidateQueries({ queryKey: ['bug-parameters'] });
      await queryClient.refetchQueries({ queryKey: ['bug-parameters-all'] });

      toast({
        title: 'Success',
        description: 'Parameter updated successfully',
      });
      setIsEditDialogOpen(false);
      setSelectedParameter(null);
      resetForm();
    },
    onError: (error: any) => {
      toast({
        title: 'Error',
        description: error.message || 'Failed to update parameter',
        variant: 'destructive',
      });
    },
  });

  // Delete mutation
  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.deleteParameter(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['bug-parameters-all'] });
      toast({
        title: 'Success',
        description: 'Parameter deleted successfully',
      });
      setIsDeleteDialogOpen(false);
      setSelectedParameter(null);
    },
    onError: (error: any) => {
      toast({
        title: 'Error',
        description: error.message || 'Failed to delete parameter',
        variant: 'destructive',
      });
    },
  });

  // Toggle active/inactive mutation
  const toggleActiveMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      api.updateParameter(id, { is_active: isActive ? 1 : 0 }),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['bug-parameters-all'] });
      queryClient.invalidateQueries({ queryKey: ['bug-parameters'] });
      toast({
        title: 'Success',
        description: `Parameter ${
          variables.isActive ? 'activated' : 'deactivated'
        } successfully`,
      });
    },
    onError: (error: any) => {
      toast({
        title: 'Error',
        description: error.message || 'Failed to toggle parameter status',
        variant: 'destructive',
      });
    },
  });

  const sortedParameters = useMemo(() => {
    const sorted = [...parameters];
    const directionMultiplier = sortConfig.direction === 'asc' ? 1 : -1;

    const compareStrings = (a: string, b: string) =>
      a.localeCompare(b, undefined, { sensitivity: 'base' }) *
      directionMultiplier;

    const compareNumbers = (a: number, b: number) =>
      (a - b) * directionMultiplier;

    sorted.sort((a, b) => {
      switch (sortConfig.key) {
        case 'field':
          return compareStrings(a.field, b.field);
        case 'fieldLabel':
          return compareStrings(a.fieldLabel, b.fieldLabel);
        case 'type':
          return compareStrings(a.type, b.type);
        case 'options':
          return compareNumbers(a.options?.length || 0, b.options?.length || 0);
        case 'required':
          return compareNumbers(a.required ? 1 : 0, b.required ? 1 : 0);
        case 'order':
        default:
          return compareNumbers(a.order, b.order);
      }
    });

    return sorted;
  }, [parameters, sortConfig]);

  const paginatedParameters = useMemo(() => {
    const startIndex = (page - 1) * pageSize;
    return sortedParameters.slice(startIndex, startIndex + pageSize);
  }, [sortedParameters, page, pageSize]);

  useEffect(() => {
    const totalPages = Math.max(
      1,
      Math.ceil(sortedParameters.length / pageSize)
    );
    if (page > totalPages) {
      setPage(totalPages);
    }
  }, [sortedParameters.length, pageSize, page]);

  const toggleSort = (key: SortKey) => {
    setSortConfig((previous) => {
      if (previous.key === key) {
        return {
          key,
          direction: previous.direction === 'asc' ? 'desc' : 'asc',
        };
      }
      return { key, direction: 'asc' };
    });
  };

  const renderSortIcon = (key: SortKey) => {
    if (sortConfig.key !== key) {
      return <ChevronsUpDown className="h-4 w-4 text-muted-foreground" />;
    }

    return sortConfig.direction === 'asc' ? (
      <ArrowUp className="h-4 w-4 text-foreground" />
    ) : (
      <ArrowDown className="h-4 w-4 text-foreground" />
    );
  };

  const renderSortableHeader = (
    label: string,
    key: SortKey,
    options?: { className?: string; align?: 'left' | 'right' | 'center' }
  ) => (
    <TableHead
      className={cn('whitespace-nowrap', options?.className)}
      key={key}
    >
      <button
        type="button"
        onClick={() => toggleSort(key)}
        className={cn(
          'group flex w-full items-center gap-1 text-xs font-semibold text-muted-foreground transition hover:text-foreground sm:text-sm',
          options?.align === 'right'
            ? 'justify-end text-right'
            : options?.align === 'center'
              ? 'justify-center text-center'
              : 'justify-start text-left'
        )}
      >
        {options?.align === 'right' ? (
          <>
            {renderSortIcon(key)}
            <span className="truncate">{label}</span>
          </>
        ) : (
          <>
            <span className="truncate">{label}</span>
            {renderSortIcon(key)}
          </>
        )}
      </button>
    </TableHead>
  );

  const resetForm = () => {
    setFormData({
      field: '',
      fieldLabel: '',
      type: 'text',
      options: '',
      minValue: '',
      maxValue: '',
      required: false,
      placeholder: '',
      helpText: '',
      order: 100,
    });
  };

  const openCreateDialog = () => {
    resetForm();
    setIsCreateDialogOpen(true);
  };

  const openEditDialog = (param: BugParameter) => {
    setSelectedParameter(param);

    // Convert timestamps to date strings for date/datetime types
    const minValueStr =
      param.type === 'date'
        ? timestampToDate(param.minValue)
        : param.type === 'datetime'
          ? timestampToDatetime(param.minValue)
          : param.minValue?.toString() || '';

    const maxValueStr =
      param.type === 'date'
        ? timestampToDate(param.maxValue)
        : param.type === 'datetime'
          ? timestampToDatetime(param.maxValue)
          : param.maxValue?.toString() || '';

    setFormData({
      field: param.field,
      fieldLabel: param.fieldLabel,
      type: param.type,
      options: param.options?.join(', ') || '',
      minValue: minValueStr,
      maxValue: maxValueStr,
      required: param.required,
      placeholder: param.placeholder || '',
      helpText: param.helpText || '',
      order: param.order,
    });
    setIsEditDialogOpen(true);
  };

  const openDeleteDialog = (param: BugParameter) => {
    setSelectedParameter(param);
    setIsDeleteDialogOpen(true);
  };

  const handleCreate = () => {
    console.log('handleCreate called');
    console.log('formData:', formData);

    if (!formData.field || !formData.fieldLabel) {
      console.log('Validation failed: missing field or fieldLabel');
      toast({
        title: 'Error',
        description: 'Field name and label are required',
        variant: 'destructive',
      });
      return;
    }

    if (
      (formData.type === 'select' || formData.type === 'multiselect') &&
      !formData.options.trim()
    ) {
      console.log('Validation failed: missing options');
      toast({
        title: 'Error',
        description: 'Options are required for dropdown fields',
        variant: 'destructive',
      });
      return;
    }

    // Validate number field min/max
    if (formData.type === 'number') {
      const min = formData.minValue ? parseInt(formData.minValue) : undefined;
      const max = formData.maxValue ? parseInt(formData.maxValue) : undefined;

      if (min !== undefined && max !== undefined && min > max) {
        console.log('Validation failed: invalid number range');
        toast({
          title: 'Error',
          description: 'Minimum value cannot be greater than maximum value',
          variant: 'destructive',
        });
        return;
      }
    }

    // Validate date field min/max
    if (formData.type === 'date' || formData.type === 'datetime') {
      const min = dateToTimestamp(formData.minValue);
      const max = dateToTimestamp(formData.maxValue);

      if (min !== undefined && max !== undefined && min > max) {
        toast({
          title: 'Error',
          description: 'Minimum date cannot be after maximum date',
          variant: 'destructive',
        });
        return;
      }
    }

    const paramData = {
      field: formData.field,
      fieldLabel: formData.fieldLabel,
      type: formData.type,
      options:
        formData.type === 'select' || formData.type === 'multiselect'
          ? formData.options.split(',').map((opt) => opt.trim())
          : undefined,
      minValue:
        formData.type === 'number' && formData.minValue
          ? parseInt(formData.minValue)
          : (formData.type === 'date' || formData.type === 'datetime') &&
              formData.minValue
            ? dateToTimestamp(formData.minValue)
            : undefined,
      maxValue:
        formData.type === 'number' && formData.maxValue
          ? parseInt(formData.maxValue)
          : (formData.type === 'date' || formData.type === 'datetime') &&
              formData.maxValue
            ? dateToTimestamp(formData.maxValue)
            : undefined,
      required: formData.required ? 1 : 0,
      placeholder: formData.placeholder || undefined,
      helpText: formData.helpText || undefined,
      order: formData.order,
    };

    console.log('Creating parameter with data:', paramData);
    createMutation.mutate(paramData);
  };

  const handleUpdate = () => {
    if (!selectedParameter) return;

    // Validate number field min/max
    if (formData.type === 'number') {
      const min = formData.minValue ? parseInt(formData.minValue) : undefined;
      const max = formData.maxValue ? parseInt(formData.maxValue) : undefined;

      if (min !== undefined && max !== undefined && min > max) {
        toast({
          title: 'Error',
          description: 'Minimum value cannot be greater than maximum value',
          variant: 'destructive',
        });
        return;
      }
    }

    // Validate date field min/max
    if (formData.type === 'date' || formData.type === 'datetime') {
      const min = dateToTimestamp(formData.minValue);
      const max = dateToTimestamp(formData.maxValue);

      if (min !== undefined && max !== undefined && min > max) {
        toast({
          title: 'Error',
          description: 'Minimum date cannot be after maximum date',
          variant: 'destructive',
        });
        return;
      }
    }

    const paramData = {
      fieldLabel: formData.fieldLabel,
      type: formData.type,
      options:
        formData.type === 'select' || formData.type === 'multiselect'
          ? formData.options.split(',').map((opt) => opt.trim())
          : undefined,
      minValue:
        formData.type === 'number' && formData.minValue
          ? parseInt(formData.minValue)
          : (formData.type === 'date' || formData.type === 'datetime') &&
              formData.minValue
            ? dateToTimestamp(formData.minValue)
            : undefined,
      maxValue:
        formData.type === 'number' && formData.maxValue
          ? parseInt(formData.maxValue)
          : (formData.type === 'date' || formData.type === 'datetime') &&
              formData.maxValue
            ? dateToTimestamp(formData.maxValue)
            : undefined,
      required: formData.required ? 1 : 0,
      placeholder: formData.placeholder || undefined,
      helpText: formData.helpText || undefined,
      order: formData.order,
    };

    updateMutation.mutate({ id: selectedParameter.id, data: paramData });
  };

  const handleDelete = () => {
    if (!selectedParameter) return;
    deleteMutation.mutate(selectedParameter.id);
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Settings2 className="h-5 w-5" />
                Bug Form Parameters
              </CardTitle>
              <CardDescription>
                Configure fields and options that appear in the Create/Edit Bug
                form
              </CardDescription>
            </div>
            <Button onClick={openCreateDialog} className="gap-2">
              <Plus className="h-4 w-4" />
              Add Parameter
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="flex items-center justify-center p-8">
              <Loader2 className="h-6 w-6 animate-spin" />
            </div>
          ) : (
            <>
              <div className="rounded-md border overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="hidden sm:table-cell">
                        Order
                      </TableHead>
                      {renderSortableHeader('Field', 'field')}
                      <TableHead className="hidden md:table-cell">
                        Label
                      </TableHead>
                      {renderSortableHeader('Type', 'type')}
                      <TableHead className="hidden lg:table-cell">
                        Options
                      </TableHead>
                      <TableHead className="text-center hidden sm:table-cell">
                        Required
                      </TableHead>
                      <TableHead className="text-center hidden md:table-cell">
                        Status
                      </TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {paginatedParameters.length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={8}
                          className="text-center text-muted-foreground"
                        >
                          No parameters configured
                        </TableCell>
                      </TableRow>
                    ) : (
                      paginatedParameters.map((param) => (
                        <TableRow key={param.id}>
                          <TableCell className="hidden sm:table-cell">
                            <Badge variant="outline">{param.order}</Badge>
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-col gap-1">
                              <code className="text-xs bg-muted px-2 py-1 rounded">
                                {param.field}
                              </code>
                              <span className="md:hidden text-xs text-muted-foreground">
                                {param.fieldLabel}
                              </span>
                            </div>
                          </TableCell>
                          <TableCell className="font-medium hidden md:table-cell">
                            {param.fieldLabel}
                          </TableCell>
                          <TableCell>
                            <Badge variant="secondary">{param.type}</Badge>
                          </TableCell>
                          <TableCell className="max-w-xs hidden lg:table-cell">
                            {param.options ? (
                              <div className="flex flex-wrap gap-1">
                                {param.options
                                  .slice(0, 3)
                                  .map((opt: string, idx: number) => (
                                    <Badge
                                      key={idx}
                                      variant="outline"
                                      className="text-xs"
                                    >
                                      {opt}
                                    </Badge>
                                  ))}
                                {param.options.length > 3 && (
                                  <Badge variant="outline" className="text-xs">
                                    +{param.options.length - 3} more
                                  </Badge>
                                )}
                              </div>
                            ) : (
                              <span className="text-muted-foreground text-sm">
                                -
                              </span>
                            )}
                          </TableCell>
                          <TableCell className="text-center hidden sm:table-cell">
                            {param.required ? (
                              <Badge className="bg-red-500">Required</Badge>
                            ) : (
                              <Badge variant="outline">Optional</Badge>
                            )}
                          </TableCell>
                          <TableCell className="text-center hidden md:table-cell">
                            {param.isActive !== false ? (
                              <Badge className="bg-green-500">Active</Badge>
                            ) : (
                              <Badge
                                variant="outline"
                                className="text-muted-foreground"
                              >
                                Inactive
                              </Badge>
                            )}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex justify-end gap-1">
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() =>
                                  !param.isSystemField &&
                                  toggleActiveMutation.mutate({
                                    id: param.id,
                                    isActive: param.isActive === false,
                                  })
                                }
                                disabled={param.isSystemField}
                                className={
                                  param.isSystemField
                                    ? 'opacity-50 cursor-not-allowed'
                                    : ''
                                }
                                title={
                                  param.isSystemField
                                    ? 'System parameters cannot be deactivated'
                                    : param.isActive !== false
                                      ? 'Hide parameter'
                                      : 'Show parameter'
                                }
                              >
                                {param.isActive !== false ? (
                                  <Eye className="h-4 w-4" />
                                ) : (
                                  <EyeOff className="h-4 w-4 text-muted-foreground" />
                                )}
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => openEditDialog(param)}
                              >
                                <Pencil className="h-4 w-4" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() =>
                                  !param.isSystemField &&
                                  openDeleteDialog(param)
                                }
                                disabled={param.isSystemField}
                                className={
                                  param.isSystemField
                                    ? 'opacity-50 cursor-not-allowed'
                                    : ''
                                }
                                title={
                                  param.isSystemField
                                    ? 'System parameters cannot be deleted'
                                    : 'Delete parameter'
                                }
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>

              <DataTablePagination
                page={page}
                pageSize={pageSize}
                totalItems={sortedParameters.length}
                onPageChange={setPage}
                onPageSizeChange={(size) => {
                  setPageSize(size);
                  setPage(1);
                }}
              />

              <div className="mt-6 grid gap-4 md:grid-cols-3">
                <div className="rounded-lg border p-4">
                  <h4 className="font-medium mb-2 flex items-center gap-2">
                    <ListChecks className="h-4 w-4" />
                    Field Types
                  </h4>
                  <div className="space-y-2 text-sm">
                    <div>
                      <strong>Select:</strong> Dropdown with predefined options
                    </div>
                    <div>
                      <strong>Text:</strong> Single-line text input
                    </div>
                    <div>
                      <strong>Textarea:</strong> Multi-line text input
                    </div>
                  </div>
                </div>

                <div className="rounded-lg border bg-amber-50 dark:bg-amber-950 p-4">
                  <h4 className="font-medium mb-2 flex items-center gap-2 text-amber-900 dark:text-amber-100">
                    🔢 Field Order
                  </h4>
                  <div className="space-y-2 text-sm text-amber-900 dark:text-amber-100">
                    <div>
                      <strong>Purpose:</strong> Controls display sequence in bug
                      forms
                    </div>
                    <div>
                      <strong>Rule:</strong> Lower numbers appear first (1 → 2 →
                      3)
                    </div>
                    <div>
                      <strong>Tip:</strong> Use increments of 10 (10, 20, 30)
                      for flexibility
                    </div>
                    <div>
                      <strong>Example:</strong> Order 5 displays before Order 15
                    </div>
                  </div>
                </div>

                <div className="rounded-lg bg-blue-50 dark:bg-blue-950 p-4">
                  <p className="text-sm text-blue-900 dark:text-blue-100">
                    <strong>ℹ️ Info:</strong> Changes to parameters will affect
                    the Create Bug and Edit Bug forms. System parameters
                    (status, priority, severity) cannot be deleted but can be
                    modified.
                  </p>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Create Parameter Dialog */}
      <Dialog open={isCreateDialogOpen} onOpenChange={setIsCreateDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Add New Parameter</DialogTitle>
            <DialogDescription>
              Create a new field for the bug form
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="create-field">Field Name *</Label>
                <Input
                  id="create-field"
                  value={formData.field}
                  onChange={(e) =>
                    setFormData({ ...formData, field: e.target.value })
                  }
                  placeholder="e.g., affectedVersion"
                />
                <p className="text-xs text-muted-foreground">
                  Internal field name (camelCase, no spaces)
                </p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="create-fieldLabel">Display Label *</Label>
                <Input
                  id="create-fieldLabel"
                  value={formData.fieldLabel}
                  onChange={(e) =>
                    setFormData({ ...formData, fieldLabel: e.target.value })
                  }
                  placeholder="e.g., Affected Version"
                />
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="create-type">Field Type *</Label>
                <Select
                  value={formData.type}
                  onValueChange={(value: 'select' | 'text' | 'textarea') =>
                    setFormData({ ...formData, type: value })
                  }
                >
                  <SelectTrigger id="create-type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {fieldTypes.map((type) => (
                      <SelectItem key={type.value} value={type.value}>
                        {type.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="create-order">Order</Label>
                <Input
                  id="create-order"
                  type="number"
                  value={formData.order}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      order: parseInt(e.target.value),
                    })
                  }
                  placeholder="100"
                />
                <p className="text-xs text-muted-foreground">
                  <strong>Display order in bug form:</strong> Lower numbers
                  appear first (e.g., order 1 before order 10).
                  <br />
                  💡 <strong>Tip:</strong> Use increments of 10 (10, 20, 30...)
                  to allow inserting fields between existing ones later.
                </p>
              </div>
            </div>

            {(formData.type === 'select' ||
              formData.type === 'multiselect') && (
              <div className="space-y-2">
                <Label htmlFor="create-options">Options *</Label>
                <Textarea
                  id="create-options"
                  value={formData.options}
                  onChange={(e) =>
                    setFormData({ ...formData, options: e.target.value })
                  }
                  placeholder="Enter options separated by commas&#10;e.g., v1.0, v2.0, v3.0"
                  rows={3}
                />
                <p className="text-xs text-muted-foreground">
                  Separate options with commas
                </p>
              </div>
            )}

            {formData.type === 'number' && (
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="create-minValue">Minimum Value</Label>
                  <Input
                    id="create-minValue"
                    type="number"
                    value={formData.minValue}
                    onChange={(e) =>
                      setFormData({ ...formData, minValue: e.target.value })
                    }
                    placeholder="e.g., 0"
                  />
                  <p className="text-xs text-muted-foreground">
                    Optional minimum allowed value
                  </p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="create-maxValue">Maximum Value</Label>
                  <Input
                    id="create-maxValue"
                    type="number"
                    value={formData.maxValue}
                    onChange={(e) =>
                      setFormData({ ...formData, maxValue: e.target.value })
                    }
                    placeholder="e.g., 100"
                  />
                  <p className="text-xs text-muted-foreground">
                    Optional maximum allowed value
                  </p>
                </div>
              </div>
            )}

            {formData.type === 'date' && (
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="create-minDate">Minimum Date</Label>
                  <Input
                    id="create-minDate"
                    type="date"
                    value={formData.minValue}
                    onChange={(e) =>
                      setFormData({ ...formData, minValue: e.target.value })
                    }
                  />
                  <p className="text-xs text-muted-foreground">
                    Optional earliest allowed date
                  </p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="create-maxDate">Maximum Date</Label>
                  <Input
                    id="create-maxDate"
                    type="date"
                    value={formData.maxValue}
                    onChange={(e) =>
                      setFormData({ ...formData, maxValue: e.target.value })
                    }
                  />
                  <p className="text-xs text-muted-foreground">
                    Optional latest allowed date
                  </p>
                </div>
              </div>
            )}

            {formData.type === 'datetime' && (
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="create-minDatetime">
                    Minimum Date & Time
                  </Label>
                  <Input
                    id="create-minDatetime"
                    type="datetime-local"
                    value={formData.minValue}
                    onChange={(e) =>
                      setFormData({ ...formData, minValue: e.target.value })
                    }
                  />
                  <p className="text-xs text-muted-foreground">
                    Optional earliest allowed date/time
                  </p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="create-maxDatetime">
                    Maximum Date & Time
                  </Label>
                  <Input
                    id="create-maxDatetime"
                    type="datetime-local"
                    value={formData.maxValue}
                    onChange={(e) =>
                      setFormData({ ...formData, maxValue: e.target.value })
                    }
                  />
                  <p className="text-xs text-muted-foreground">
                    Optional latest allowed date/time
                  </p>
                </div>
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="create-placeholder">Placeholder</Label>
              <Input
                id="create-placeholder"
                value={formData.placeholder}
                onChange={(e) =>
                  setFormData({ ...formData, placeholder: e.target.value })
                }
                placeholder="e.g., Select version..."
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="create-helpText">Help Text</Label>
              <Textarea
                id="create-helpText"
                value={formData.helpText}
                onChange={(e) =>
                  setFormData({ ...formData, helpText: e.target.value })
                }
                placeholder="Additional information to help users fill this field"
                rows={2}
              />
            </div>

            <div className="flex items-center space-x-2">
              <input
                type="checkbox"
                id="create-required"
                checked={formData.required}
                onChange={(e) =>
                  setFormData({ ...formData, required: e.target.checked })
                }
                className="h-4 w-4"
              />
              <Label htmlFor="create-required" className="cursor-pointer">
                Required field
              </Label>
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setIsCreateDialogOpen(false)}
              disabled={createMutation.isPending}
            >
              Cancel
            </Button>
            <Button onClick={handleCreate} disabled={createMutation.isPending}>
              {createMutation.isPending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Creating...
                </>
              ) : (
                'Create Parameter'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Parameter Dialog */}
      <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Edit Parameter</DialogTitle>
            <DialogDescription>Modify field configuration</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="edit-field">Field Name</Label>
                <Input
                  id="edit-field"
                  value={formData.field}
                  onChange={(e) =>
                    setFormData({ ...formData, field: e.target.value })
                  }
                  disabled
                  className="bg-muted"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-fieldLabel">Display Label *</Label>
                <Input
                  id="edit-fieldLabel"
                  value={formData.fieldLabel}
                  onChange={(e) =>
                    setFormData({ ...formData, fieldLabel: e.target.value })
                  }
                />
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="edit-type">Field Type</Label>
                <Select
                  value={formData.type}
                  onValueChange={(value: 'select' | 'text' | 'textarea') =>
                    setFormData({ ...formData, type: value })
                  }
                >
                  <SelectTrigger id="edit-type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {fieldTypes.map((type) => (
                      <SelectItem key={type.value} value={type.value}>
                        {type.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-order">Order</Label>
                <Input
                  id="edit-order"
                  type="number"
                  value={formData.order}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      order: parseInt(e.target.value),
                    })
                  }
                />
                <p className="text-xs text-muted-foreground">
                  <strong>Display order in bug form:</strong> Lower numbers
                  appear first.
                  <br />
                  💡 Use increments of 10 to allow flexibility.
                </p>
              </div>
            </div>

            {(formData.type === 'select' ||
              formData.type === 'multiselect') && (
              <div className="space-y-2">
                <Label htmlFor="edit-options">Options</Label>
                <Textarea
                  id="edit-options"
                  value={formData.options}
                  onChange={(e) =>
                    setFormData({ ...formData, options: e.target.value })
                  }
                  placeholder="Enter options separated by commas"
                  rows={3}
                />
              </div>
            )}

            {formData.type === 'number' && (
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="edit-minValue">Minimum Value</Label>
                  <Input
                    id="edit-minValue"
                    type="number"
                    value={formData.minValue}
                    onChange={(e) =>
                      setFormData({ ...formData, minValue: e.target.value })
                    }
                    placeholder="e.g., 0"
                  />
                  <p className="text-xs text-muted-foreground">
                    Optional minimum allowed value
                  </p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit-maxValue">Maximum Value</Label>
                  <Input
                    id="edit-maxValue"
                    type="number"
                    value={formData.maxValue}
                    onChange={(e) =>
                      setFormData({ ...formData, maxValue: e.target.value })
                    }
                    placeholder="e.g., 100"
                  />
                  <p className="text-xs text-muted-foreground">
                    Optional maximum allowed value
                  </p>
                </div>
              </div>
            )}

            {formData.type === 'date' && (
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="edit-minDate">Minimum Date</Label>
                  <Input
                    id="edit-minDate"
                    type="date"
                    value={formData.minValue}
                    onChange={(e) =>
                      setFormData({ ...formData, minValue: e.target.value })
                    }
                  />
                  <p className="text-xs text-muted-foreground">
                    Optional earliest allowed date
                  </p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit-maxDate">Maximum Date</Label>
                  <Input
                    id="edit-maxDate"
                    type="date"
                    value={formData.maxValue}
                    onChange={(e) =>
                      setFormData({ ...formData, maxValue: e.target.value })
                    }
                  />
                  <p className="text-xs text-muted-foreground">
                    Optional latest allowed date
                  </p>
                </div>
              </div>
            )}

            {formData.type === 'datetime' && (
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="edit-minDatetime">Minimum Date & Time</Label>
                  <Input
                    id="edit-minDatetime"
                    type="datetime-local"
                    value={formData.minValue}
                    onChange={(e) =>
                      setFormData({ ...formData, minValue: e.target.value })
                    }
                  />
                  <p className="text-xs text-muted-foreground">
                    Optional earliest allowed date/time
                  </p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit-maxDatetime">Maximum Date & Time</Label>
                  <Input
                    id="edit-maxDatetime"
                    type="datetime-local"
                    value={formData.maxValue}
                    onChange={(e) =>
                      setFormData({ ...formData, maxValue: e.target.value })
                    }
                  />
                  <p className="text-xs text-muted-foreground">
                    Optional latest allowed date/time
                  </p>
                </div>
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="edit-placeholder">Placeholder</Label>
              <Input
                id="edit-placeholder"
                value={formData.placeholder}
                onChange={(e) =>
                  setFormData({ ...formData, placeholder: e.target.value })
                }
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="edit-helpText">Help Text</Label>
              <Textarea
                id="edit-helpText"
                value={formData.helpText}
                onChange={(e) =>
                  setFormData({ ...formData, helpText: e.target.value })
                }
                rows={2}
              />
            </div>

            <div className="flex items-center space-x-2">
              <input
                type="checkbox"
                id="edit-required"
                checked={formData.required}
                onChange={(e) =>
                  setFormData({ ...formData, required: e.target.checked })
                }
                className="h-4 w-4"
              />
              <Label htmlFor="edit-required" className="cursor-pointer">
                Required field
              </Label>
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setIsEditDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button onClick={handleUpdate}>Update Parameter</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <AlertDialog
        open={isDeleteDialogOpen}
        onOpenChange={setIsDeleteDialogOpen}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Are you sure?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete the parameter{' '}
              <strong>{selectedParameter?.fieldLabel}</strong>. This field will
              no longer appear in the bug form. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Delete Parameter
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

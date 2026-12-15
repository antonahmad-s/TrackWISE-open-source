import { useEffect, useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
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
import { Label } from '@/components/ui/label';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { useToast } from '@/hooks/use-toast';
import {
  Pencil,
  Trash2,
  Search,
  Loader2,
  UserPlus,
  ArrowUp,
  ArrowDown,
  ChevronsUpDown,
  AlertCircle,
} from 'lucide-react';
import { formatDistanceFromNow } from '@/lib/date';
import { DataTablePagination } from '@/components/DataTablePagination';
import { cn } from '@/lib/utils';
import { api, type ApiResponse } from '@/lib/api';
import type { User } from '@/types';

interface UserFormData {
  username: string;
  email: string;
  password?: string;
  fullName: string;
  role: string;
  telegramUsername?: string;
  telegramNotificationsEnabled?: number;
}

const roleColors: Record<string, string> = {
  superadmin: 'bg-purple-500',
  admin: 'bg-red-500',
  qa: 'bg-blue-500',
  be: 'bg-green-500',
  fe: 'bg-yellow-500',
  mobile: 'bg-orange-500',
  pm: 'bg-pink-500',
};

const roleLabels: Record<string, string> = {
  superadmin: 'Super Admin',
  admin: 'Admin',
  qa: 'QA',
  be: 'Backend',
  fe: 'Frontend',
  mobile: 'Mobile',
  pm: 'Product Manager',
};

type SortDirection = 'asc' | 'desc';
type SortKey = 'username' | 'fullName' | 'email' | 'role' | 'createdAt';

export function UserManagement() {
  const [searchQuery, setSearchQuery] = useState('');
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [formData, setFormData] = useState<UserFormData>({
    username: '',
    email: '',
    password: '',
    fullName: '',
    role: 'qa',
    telegramUsername: '',
    telegramNotificationsEnabled: 1,
  });
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [sortConfig, setSortConfig] = useState<{
    key: SortKey;
    direction: SortDirection;
  }>({
    key: 'createdAt',
    direction: 'desc',
  });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const { toast } = useToast();
  const queryClient = useQueryClient();

  // Fetch users
  const {
    data: usersData,
    isLoading,
    error: fetchError,
  } = useQuery<ApiResponse<User[]>>({
    queryKey: ['admin-users'],
    queryFn: async () => {
      return api.getAllUsersAdmin();
    },
  });

  // Create user mutation
  const createUserMutation = useMutation({
    mutationFn: async (data: UserFormData) => {
      return api.createUserAdmin(data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      setIsCreateDialogOpen(false);
      resetForm();
      toast({
        title: 'Success',
        description: 'User created successfully',
      });
    },
    onError: (error: Error) => {
      // Check if error message indicates duplicate username or email
      const errorMessage = error.message || '';
      const isUsernameExists = errorMessage
        .toLowerCase()
        .includes('username already exists');
      const isEmailExists = errorMessage
        .toLowerCase()
        .includes('email already exists');

      let title = 'Error';
      let description = errorMessage;

      if (isUsernameExists) {
        title = 'Username Already Exists';
        description = `The username "${formData.username}" is already taken. Please choose a different username.`;
      } else if (isEmailExists) {
        title = 'Email Already Exists';
        description = `The email "${formData.email}" is already registered. Please use a different email.`;
      }

      toast({
        title,
        description,
        variant: 'destructive',
      });
    },
  });

  // Update user mutation
  const updateUserMutation = useMutation({
    mutationFn: async ({
      id,
      data,
    }: {
      id: string;
      data: Partial<UserFormData>;
    }) => {
      return api.updateUserAdmin(id, data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      setIsEditDialogOpen(false);
      setSelectedUser(null);
      resetForm();
      toast({
        title: 'Success',
        description: 'User updated successfully',
      });
    },
    onError: (error: Error) => {
      toast({
        title: 'Error',
        description: error.message,
        variant: 'destructive',
      });
    },
  });

  // Delete user mutation
  const deleteUserMutation = useMutation({
    mutationFn: async (id: string) => {
      return api.deleteUserAdmin(id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      setIsDeleteDialogOpen(false);
      setSelectedUser(null);
      toast({
        title: 'Success',
        description: 'User deleted successfully',
      });
    },
    onError: (error: Error) => {
      toast({
        title: 'Error',
        description: error.message,
        variant: 'destructive',
      });
    },
  });

  const resetForm = () => {
    setFormData({
      username: '',
      email: '',
      password: '',
      fullName: '',
      role: 'qa',
      telegramUsername: '',
      telegramNotificationsEnabled: 1,
    });
    setFormErrors({});
  };

  const openCreateDialog = () => {
    resetForm();
    setIsCreateDialogOpen(true);
  };

  const openEditDialog = (user: User) => {
    setSelectedUser(user);

    // Convert boolean to number if needed
    let telegramEnabled = 1;
    if (
      user.telegramNotificationsEnabled !== undefined &&
      user.telegramNotificationsEnabled !== null
    ) {
      // Handle both boolean and number types
      if (typeof user.telegramNotificationsEnabled === 'boolean') {
        telegramEnabled = user.telegramNotificationsEnabled ? 1 : 0;
      } else {
        telegramEnabled = user.telegramNotificationsEnabled;
      }
    }

    const newFormData = {
      username: user.username,
      email: user.email,
      password: '', // Don't populate password
      fullName: user.fullName || '',
      role: user.role,
      telegramUsername: user.telegramUsername || '',
      telegramNotificationsEnabled: telegramEnabled,
    };

    setFormData(newFormData);
    setIsEditDialogOpen(true);
  };

  const openDeleteDialog = (user: User) => {
    setSelectedUser(user);
    setIsDeleteDialogOpen(true);
  };

  const validateForm = (isCreate: boolean): boolean => {
    const errors: Record<string, string> = {};

    if (!formData.username.trim()) {
      errors.username = 'Username is required';
    }
    if (!formData.fullName.trim()) {
      errors.fullName = 'Full Name is required';
    }
    if (!formData.email.trim()) {
      errors.email = 'Email is required';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
      errors.email = 'Please enter a valid email address';
    }
    if (isCreate && !formData.password?.trim()) {
      errors.password = 'Password is required';
    }
    if (!formData.role) {
      errors.role = 'Role is required';
    }

    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleCreate = () => {
    if (!validateForm(true)) {
      toast({
        title: 'Validation Error',
        description: 'Please fill in all required fields',
        variant: 'destructive',
      });
      return;
    }
    createUserMutation.mutate(formData);
  };

  const handleUpdate = () => {
    if (!selectedUser) return;

    // Only send password if it's been changed
    const updateData = { ...formData };
    if (!updateData.password) {
      delete updateData.password;
    }

    updateUserMutation.mutate({
      id: selectedUser.id,
      data: updateData,
    });
  };

  const handleDelete = () => {
    if (!selectedUser) return;
    deleteUserMutation.mutate(selectedUser.id);
  };

  const users = usersData?.data || [];
  const filteredUsers = users.filter(
    (user: User) =>
      user.username.toLowerCase().includes(searchQuery.toLowerCase()) ||
      user.email.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (user.fullName?.toLowerCase() || '').includes(searchQuery.toLowerCase())
  );

  useEffect(() => {
    setPage(1);
  }, [searchQuery]);

  const sortedUsers = useMemo(() => {
    const sorted = [...filteredUsers];
    const directionMultiplier = sortConfig.direction === 'asc' ? 1 : -1;

    const compareStrings = (a: string, b: string) =>
      a.localeCompare(b, undefined, { sensitivity: 'base' }) *
      directionMultiplier;

    const compareDates = (a: string, b: string) => {
      const dateA = new Date(a).getTime();
      const dateB = new Date(b).getTime();
      return (dateA - dateB) * directionMultiplier;
    };

    sorted.sort((a, b) => {
      switch (sortConfig.key) {
        case 'username':
          return compareStrings(a.username, b.username);
        case 'fullName':
          return compareStrings(a.fullName || '', b.fullName || '');
        case 'email':
          return compareStrings(a.email, b.email);
        case 'role':
          return compareStrings(a.role, b.role);
        case 'createdAt':
        default:
          return compareDates(a.createdAt, b.createdAt);
      }
    });

    return sorted;
  }, [filteredUsers, sortConfig]);

  const paginatedUsers = useMemo(() => {
    const startIndex = (page - 1) * pageSize;
    return sortedUsers.slice(startIndex, startIndex + pageSize);
  }, [sortedUsers, page, pageSize]);

  useEffect(() => {
    const totalPages = Math.max(1, Math.ceil(sortedUsers.length / pageSize));
    if (page > totalPages) {
      setPage(totalPages);
    }
  }, [sortedUsers.length, pageSize, page]);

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

  return (
    <>
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>User Management</CardTitle>
              <CardDescription>
                Create, edit, and manage user accounts and roles
              </CardDescription>
            </div>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  queryClient.invalidateQueries({ queryKey: ['admin-users'] });
                  toast({
                    title: 'Refreshed',
                    description: 'User data refreshed from server',
                  });
                }}
                className="gap-2"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M21 2v6h-6" />
                  <path d="M3 12a9 9 0 0 1 15-6.7L21 8" />
                  <path d="M3 22v-6h6" />
                  <path d="M21 12a9 9 0 0 1-15 6.7L3 16" />
                </svg>
                Refresh
              </Button>
              <Button onClick={openCreateDialog} className="gap-2">
                <UserPlus className="h-4 w-4" />
                Add User
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {/* Search */}
          <div className="mb-4 flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                name="user-search-filter"
                placeholder="Search users..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-10"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck="false"
              />
            </div>
          </div>

          {/* Table */}
          {fetchError ? (
            <div className="rounded-md border border-destructive p-8">
              <div className="flex flex-col items-center justify-center gap-4 text-center">
                <AlertCircle className="h-12 w-12 text-destructive" />
                <div>
                  <h3 className="text-lg font-semibold text-destructive mb-2">
                    Access Denied
                  </h3>
                  <p className="text-sm text-muted-foreground max-w-md">
                    {(fetchError as Error).message}
                  </p>
                </div>
              </div>
            </div>
          ) : isLoading ? (
            <div className="flex items-center justify-center p-8">
              <Loader2 className="h-6 w-6 animate-spin" />
            </div>
          ) : (
            <div className="rounded-md border overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    {renderSortableHeader('Username', 'username')}
                    <TableHead className="hidden md:table-cell">
                      Full Name
                    </TableHead>
                    <TableHead className="hidden lg:table-cell">
                      Email
                    </TableHead>
                    {renderSortableHeader('Role', 'role')}
                    <TableHead className="text-center hidden sm:table-cell">
                      Telegram
                    </TableHead>
                    <TableHead className="hidden xl:table-cell">
                      Created
                    </TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {paginatedUsers.length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={7}
                        className="text-center text-muted-foreground"
                      >
                        No users found
                      </TableCell>
                    </TableRow>
                  ) : (
                    paginatedUsers.map((user) => (
                      <TableRow key={user.id}>
                        <TableCell className="font-medium">
                          <div className="flex flex-col gap-1">
                            <span>{user.username}</span>
                            <span className="md:hidden text-xs text-muted-foreground">
                              {user.fullName || '-'}
                            </span>
                            <span className="lg:hidden text-xs text-muted-foreground truncate max-w-[150px]">
                              {user.email}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell className="hidden md:table-cell">
                          {user.fullName || '-'}
                        </TableCell>
                        <TableCell className="hidden lg:table-cell">
                          {user.email}
                        </TableCell>
                        <TableCell>
                          <Badge className={roleColors[user.role]}>
                            {roleLabels[user.role]}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-center hidden sm:table-cell">
                          <div className="flex flex-col items-center gap-1">
                            {user.telegramUserId && user.telegramChatId ? (
                              <Badge
                                variant="secondary"
                                className="bg-green-100 text-green-800"
                              >
                                Connected
                              </Badge>
                            ) : user.telegramUsername ? (
                              <Badge
                                variant="outline"
                                className="text-orange-600 border-orange-600"
                              >
                                Pending
                              </Badge>
                            ) : (
                              <Badge variant="outline">Not Set</Badge>
                            )}
                            {user.telegramUsername && (
                              <span className="text-xs text-muted-foreground">
                                @{user.telegramUsername}
                              </span>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="text-muted-foreground hidden xl:table-cell">
                          {formatDistanceFromNow(user.createdAt)}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => openEditDialog(user)}
                            >
                              <Pencil className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => openDeleteDialog(user)}
                              disabled={user.role === 'superadmin'}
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
          )}

          <DataTablePagination
            page={page}
            pageSize={pageSize}
            totalItems={sortedUsers.length}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />

          {/* Stats */}
          <div className="mt-4 flex items-center justify-between text-sm text-muted-foreground">
            <span>Total users: {users.length}</span>
            <span>
              Showing {paginatedUsers.length} of {sortedUsers.length} result
              {sortedUsers.length === 1 ? '' : 's'}
            </span>
          </div>
        </CardContent>
      </Card>

      {/* Create User Dialog */}
      <Dialog open={isCreateDialogOpen} onOpenChange={setIsCreateDialogOpen}>
        <DialogContent className="sm:max-w-[500px] w-[calc(100vw-2rem)] max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Create New User</DialogTitle>
            <DialogDescription>
              Add a new user account to the system
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="create-username">Username *</Label>
              <Input
                id="create-username"
                name="create-username"
                value={formData.username}
                onChange={(e) => {
                  setFormData({ ...formData, username: e.target.value });
                  if (formErrors.username) {
                    setFormErrors((prev) => ({ ...prev, username: '' }));
                  }
                }}
                placeholder="john.doe"
                autoComplete="off"
                className={formErrors.username ? 'border-destructive' : ''}
              />
              {formErrors.username && (
                <p className="text-xs text-destructive">
                  {formErrors.username}
                </p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="create-fullname">Full Name *</Label>
              <Input
                id="create-fullname"
                name="create-fullname"
                value={formData.fullName}
                onChange={(e) => {
                  setFormData({ ...formData, fullName: e.target.value });
                  if (formErrors.fullName) {
                    setFormErrors((prev) => ({ ...prev, fullName: '' }));
                  }
                }}
                placeholder="John Doe"
                autoComplete="off"
                className={formErrors.fullName ? 'border-destructive' : ''}
              />
              {formErrors.fullName && (
                <p className="text-xs text-destructive">
                  {formErrors.fullName}
                </p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="create-email">Email *</Label>
              <Input
                id="create-email"
                name="create-email"
                type="email"
                value={formData.email}
                onChange={(e) => {
                  setFormData({ ...formData, email: e.target.value });
                  if (formErrors.email) {
                    setFormErrors((prev) => ({ ...prev, email: '' }));
                  }
                }}
                placeholder="john.doe@example.com"
                autoComplete="off"
                className={formErrors.email ? 'border-destructive' : ''}
              />
              {formErrors.email && (
                <p className="text-xs text-destructive">{formErrors.email}</p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="create-password">Password *</Label>
              <Input
                id="create-password"
                name="create-password"
                type="password"
                value={formData.password}
                onChange={(e) => {
                  setFormData({ ...formData, password: e.target.value });
                  if (formErrors.password) {
                    setFormErrors((prev) => ({ ...prev, password: '' }));
                  }
                }}
                placeholder="••••••••"
                autoComplete="new-password"
                className={formErrors.password ? 'border-destructive' : ''}
              />
              {formErrors.password && (
                <p className="text-xs text-destructive">
                  {formErrors.password}
                </p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="create-role">Role *</Label>
              <Select
                value={formData.role}
                onValueChange={(value) =>
                  setFormData({ ...formData, role: value })
                }
              >
                <SelectTrigger id="create-role">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="qa">QA</SelectItem>
                  <SelectItem value="be">Backend Developer</SelectItem>
                  <SelectItem value="fe">Frontend Developer</SelectItem>
                  <SelectItem value="mobile">Mobile Developer</SelectItem>
                  <SelectItem value="pm">Product Manager</SelectItem>
                  <SelectItem value="admin">Admin</SelectItem>
                  <SelectItem value="superadmin">Super Admin</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="create-telegram-username">
                Telegram Username
              </Label>
              <Input
                id="create-telegram-username"
                name="create-telegram-username"
                value={formData.telegramUsername}
                onChange={(e) =>
                  setFormData({ ...formData, telegramUsername: e.target.value })
                }
                placeholder="@username (optional)"
                autoComplete="off"
              />
              <p className="text-xs text-muted-foreground">
                Telegram username used to link the bot. The user is connected automatically when they start the bot.
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="create-telegram-notifications">
                Telegram Notifications Enabled
              </Label>
              <Select
                value={formData.telegramNotificationsEnabled?.toString() ?? '1'}
                onValueChange={(value) => {
                  setFormData({
                    ...formData,
                    telegramNotificationsEnabled: parseInt(value),
                  });
                }}
              >
                <SelectTrigger id="create-telegram-notifications">
                  <SelectValue placeholder="Select status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="1">Enabled</SelectItem>
                  <SelectItem value="0">Disabled</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setIsCreateDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button
              onClick={handleCreate}
              disabled={createUserMutation.isPending}
            >
              {createUserMutation.isPending && (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              )}
              Create User
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit User Dialog */}
      <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
        <DialogContent className="sm:max-w-[500px] w-[calc(100vw-2rem)] max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Edit User</DialogTitle>
            <DialogDescription>
              Update user account information
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="edit-username">Username *</Label>
              <Input
                id="edit-username"
                name="edit-username"
                value={formData.username}
                onChange={(e) =>
                  setFormData({ ...formData, username: e.target.value })
                }
                autoComplete="off"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-fullname">Full Name *</Label>
              <Input
                id="edit-fullname"
                name="edit-fullname"
                value={formData.fullName}
                onChange={(e) =>
                  setFormData({ ...formData, fullName: e.target.value })
                }
                autoComplete="off"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-email">Email *</Label>
              <Input
                id="edit-email"
                name="edit-email"
                type="email"
                value={formData.email}
                onChange={(e) =>
                  setFormData({ ...formData, email: e.target.value })
                }
                autoComplete="off"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-password">
                Password (leave empty to keep current)
              </Label>
              <Input
                id="edit-password"
                name="edit-password"
                type="password"
                value={formData.password}
                onChange={(e) =>
                  setFormData({ ...formData, password: e.target.value })
                }
                placeholder="••••••••"
                autoComplete="new-password"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-role">Role *</Label>
              <Select
                value={formData.role}
                onValueChange={(value) =>
                  setFormData({ ...formData, role: value })
                }
              >
                <SelectTrigger id="edit-role">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="qa">QA</SelectItem>
                  <SelectItem value="be">Backend Developer</SelectItem>
                  <SelectItem value="fe">Frontend Developer</SelectItem>
                  <SelectItem value="mobile">Mobile Developer</SelectItem>
                  <SelectItem value="pm">Product Manager</SelectItem>
                  <SelectItem value="admin">Admin</SelectItem>
                  <SelectItem value="superadmin">Super Admin</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-telegram-username">Telegram Username</Label>
              <Input
                id="edit-telegram-username"
                name="edit-telegram-username"
                value={formData.telegramUsername}
                onChange={(e) =>
                  setFormData({ ...formData, telegramUsername: e.target.value })
                }
                placeholder="@username (optional)"
                autoComplete="off"
              />
              <p className="text-xs text-muted-foreground">
                Telegram username used to link the bot. The user is connected automatically when they start the bot.
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-telegram-notifications">
                Telegram Notifications Enabled
              </Label>
              <Select
                value={formData.telegramNotificationsEnabled?.toString() ?? '1'}
                onValueChange={(value) => {
                  setFormData({
                    ...formData,
                    telegramNotificationsEnabled: parseInt(value),
                  });
                }}
              >
                <SelectTrigger id="edit-telegram-notifications">
                  <SelectValue placeholder="Select status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="1">Enabled</SelectItem>
                  <SelectItem value="0">Disabled</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Current value: {formData.telegramNotificationsEnabled} (type:{' '}
                {typeof formData.telegramNotificationsEnabled})
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setIsEditDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button
              onClick={handleUpdate}
              disabled={updateUserMutation.isPending}
            >
              {updateUserMutation.isPending && (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              )}
              Update User
            </Button>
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
              This will permanently delete the user account for{' '}
              <strong>{selectedUser?.username}</strong>. This action cannot be
              undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={deleteUserMutation.isPending}
            >
              {deleteUserMutation.isPending && (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              )}
              Delete User
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

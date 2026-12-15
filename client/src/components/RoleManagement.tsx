import { useState } from 'react';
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
import { Badge } from '@/components/ui/badge';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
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
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { useToast } from '@/hooks/use-toast';
import { Plus, Pencil, Trash2, Loader2 } from 'lucide-react';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { ScrollArea } from '@/components/ui/scroll-area';
import { DataTablePagination } from '@/components/DataTablePagination';
import { api } from '@/lib/api';

interface Permission {
  id: string;
  name: string;
  description: string;
  category: string;
}

interface Role {
  id: string;
  name: string;
  displayName: string;
  description: string;
  permissions: string[]; // Array of permission IDs
  isSystem: boolean;
  color?: string;
  icon?: string;
  sortOrder?: number;
  userCount?: number;
}

interface RoleFormData {
  name: string;
  displayName: string;
  description: string;
  permissions: string[]; // Array of permission IDs
  color?: string;
}

export function RoleManagement() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [selectedRole, setSelectedRole] = useState<Role | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const [formData, setFormData] = useState<RoleFormData>({
    name: '',
    displayName: '',
    description: '',
    permissions: [],
    color: '#3b82f6',
  });

  // Fetch all available permissions
  const { data: permissionsResponse, isLoading: isLoadingPermissions } =
    useQuery({
      queryKey: ['permissions'],
      queryFn: async () => {
        return await api.getPermissions();
      },
    });

  const permissions: Permission[] = Array.isArray(permissionsResponse?.data)
    ? permissionsResponse.data
    : [];

  // Group permissions by category
  const permissionsByCategory: Record<string, Permission[]> = {};
  permissions.forEach((permission) => {
    if (!permissionsByCategory[permission.category]) {
      permissionsByCategory[permission.category] = [];
    }
    permissionsByCategory[permission.category].push(permission);
  });

  // Fetch roles
  const { data: rolesResponse, isLoading: isLoadingRoles } = useQuery({
    queryKey: ['roles'],
    queryFn: async () => {
      return await api.getRoles();
    },
  });

  const roles: Role[] = Array.isArray(rolesResponse?.data)
    ? rolesResponse.data.map((role: any) => ({
        ...role,
        permissions: Array.isArray(role.permissions) ? role.permissions : [],
      }))
    : [];

  // Create role mutation
  const createRoleMutation = useMutation({
    mutationFn: async (data: RoleFormData) => {
      return await api.createRole(data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['roles'] });
      toast({
        title: 'Success',
        description: 'Role created successfully',
      });
      setIsCreateDialogOpen(false);
      resetForm();
    },
    onError: (error: Error) => {
      toast({
        title: 'Error',
        description: error.message,
        variant: 'destructive',
      });
    },
  });

  // Update role mutation
  const updateRoleMutation = useMutation({
    mutationFn: async ({
      id,
      data,
    }: {
      id: string;
      data: Partial<RoleFormData>;
    }) => {
      return await api.updateRole(id, data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['roles'] });
      toast({
        title: 'Success',
        description: 'Role updated successfully',
      });
      setIsEditDialogOpen(false);
      setSelectedRole(null);
      resetForm();
    },
    onError: (error: Error) => {
      toast({
        title: 'Error',
        description: error.message,
        variant: 'destructive',
      });
    },
  });

  // Delete role mutation
  const deleteRoleMutation = useMutation({
    mutationFn: async (id: string) => {
      return await api.deleteRole(id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['roles'] });
      toast({
        title: 'Success',
        description: 'Role deleted successfully',
      });
      setIsDeleteDialogOpen(false);
      setSelectedRole(null);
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
      name: '',
      displayName: '',
      description: '',
      permissions: [],
      color: '#3b82f6',
    });
  };

  const handleCreateClick = () => {
    resetForm();
    setIsCreateDialogOpen(true);
  };

  const handleEditClick = (role: Role) => {
    setSelectedRole(role);
    setFormData({
      name: role.name,
      displayName: role.displayName,
      description: role.description,
      permissions: role.permissions,
      color: role.color || '#3b82f6',
    });
    setIsEditDialogOpen(true);
  };

  const handleDeleteClick = (role: Role) => {
    setSelectedRole(role);
    setIsDeleteDialogOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (formData.permissions.length === 0) {
      toast({
        title: 'Validation Error',
        description: 'Please select at least one permission',
        variant: 'destructive',
      });
      return;
    }
    createRoleMutation.mutate(formData);
  };

  const handleUpdate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRole) return;
    if (formData.permissions.length === 0) {
      toast({
        title: 'Validation Error',
        description: 'Please select at least one permission',
        variant: 'destructive',
      });
      return;
    }

    // Debug log to see what's being sent
    console.log('🔍 Update Role Data:', {
      roleId: selectedRole.id,
      roleName: selectedRole.name,
      formData: formData,
      permissionsCount: formData.permissions.length,
      permissions: formData.permissions,
    });

    updateRoleMutation.mutate({ id: selectedRole.id, data: formData });
  };

  const handleDelete = () => {
    if (!selectedRole) return;
    deleteRoleMutation.mutate(selectedRole.id);
  };

  const togglePermission = (permissionId: string) => {
    setFormData((prev) => ({
      ...prev,
      permissions: prev.permissions.includes(permissionId)
        ? prev.permissions.filter((p) => p !== permissionId)
        : [...prev.permissions, permissionId],
    }));
  };

  const toggleCategoryPermissions = (category: string, select: boolean) => {
    const categoryPermissionIds = permissionsByCategory[category].map(
      (p) => p.id
    );
    setFormData((prev) => {
      if (select) {
        // Add all category permissions, avoiding duplicates
        const combined = [...prev.permissions];
        categoryPermissionIds.forEach((id) => {
          if (!combined.includes(id)) {
            combined.push(id);
          }
        });
        return { ...prev, permissions: combined };
      } else {
        // Remove all category permissions
        return {
          ...prev,
          permissions: prev.permissions.filter(
            (p) => !categoryPermissionIds.includes(p)
          ),
        };
      }
    });
  };

  const isCategoryFullySelected = (category: string) => {
    const categoryPermissionIds = permissionsByCategory[category].map(
      (p) => p.id
    );
    return categoryPermissionIds.every((id) =>
      formData.permissions.includes(id)
    );
  };

  const isCategoryPartiallySelected = (category: string) => {
    const categoryPermissionIds = permissionsByCategory[category].map(
      (p) => p.id
    );
    const selectedCount = categoryPermissionIds.filter((id) =>
      formData.permissions.includes(id)
    ).length;
    return selectedCount > 0 && selectedCount < categoryPermissionIds.length;
  };

  const getPermissionName = (permissionId: string) => {
    const permission = permissions.find((p) => p.id === permissionId);
    return permission?.name || permissionId;
  };

  const isLoading = isLoadingRoles || isLoadingPermissions;

  // Pagination calculations
  const paginatedRoles = roles.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );
  const totalPages = Math.ceil(roles.length / itemsPerPage);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-gray-400" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-4">
          <div>
            <CardTitle>Roles</CardTitle>
            <CardDescription>
              Manage user roles and their permissions
            </CardDescription>
          </div>
          <Button onClick={handleCreateClick}>
            <Plus className="mr-2 h-4 w-4" />
            Create Role
          </Button>
        </CardHeader>
        <CardContent>
          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Role</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead>Permissions</TableHead>
                  <TableHead>Users</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginatedRoles.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={5}
                      className="text-center text-gray-500"
                    >
                      No roles found
                    </TableCell>
                  </TableRow>
                ) : (
                  paginatedRoles.map((role) => (
                    <TableRow key={role.id}>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          {role.color && (
                            <div
                              className="h-3 w-3 rounded-full"
                              style={{ backgroundColor: role.color }}
                            />
                          )}
                          <div>
                            <div className="font-medium">
                              {role.displayName}
                            </div>
                            <div className="text-sm text-gray-500">
                              {role.name}
                            </div>
                          </div>
                          {role.isSystem && (
                            <Badge variant="secondary" className="ml-2">
                              System
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="max-w-xs truncate">
                        {role.description}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">
                          {Array.isArray(role.permissions)
                            ? role.permissions.length
                            : 0}{' '}
                          permissions
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {role.userCount !== undefined ? (
                          <Badge variant="outline">
                            {role.userCount} users
                          </Badge>
                        ) : (
                          '-'
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-2">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleEditClick(role)}
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          {!role.isSystem && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleDeleteClick(role)}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>

          {/* Pagination Controls */}
          {roles.length > 0 && (
            <div className="px-2">
              <DataTablePagination
                page={currentPage}
                pageSize={itemsPerPage}
                totalItems={roles.length}
                onPageChange={setCurrentPage}
                onPageSizeChange={(newSize) => {
                  setItemsPerPage(newSize);
                  setCurrentPage(1);
                }}
                pageSizeOptions={[5, 10, 20, 50]}
              />
            </div>
          )}
        </CardContent>
      </Card>

      {/* Create Role Dialog */}
      <Dialog open={isCreateDialogOpen} onOpenChange={setIsCreateDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto w-[95vw] sm:w-full">
          <DialogHeader>
            <DialogTitle>Create New Role</DialogTitle>
            <DialogDescription>
              Define a new role with specific permissions
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="name">Role Name (System ID)</Label>
              <Input
                id="name"
                value={formData.name}
                onChange={(e) =>
                  setFormData({ ...formData, name: e.target.value })
                }
                placeholder="e.g., qa_lead"
                required
                className="w-full"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="displayName">Display Name</Label>
              <Input
                id="displayName"
                value={formData.displayName}
                onChange={(e) =>
                  setFormData({ ...formData, displayName: e.target.value })
                }
                placeholder="e.g., QA Lead"
                required
                className="w-full"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="description">Description</Label>
              <Input
                id="description"
                value={formData.description}
                onChange={(e) =>
                  setFormData({ ...formData, description: e.target.value })
                }
                placeholder="Describe the role's responsibilities"
                required
                className="w-full"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="color">Color</Label>
              <div className="flex items-center gap-3">
                <Input
                  id="color"
                  type="color"
                  value={formData.color}
                  onChange={(e) =>
                    setFormData({ ...formData, color: e.target.value })
                  }
                  className="w-20 h-10"
                />
                <span className="text-sm text-muted-foreground">
                  {formData.color}
                </span>
              </div>
            </div>

            <div className="space-y-2">
              <Label>
                Permissions ({formData.permissions.length} selected)
              </Label>
              <ScrollArea className="h-96 rounded-md border p-4">
                <Accordion type="multiple" className="w-full">
                  {Object.entries(permissionsByCategory).map(
                    ([category, perms]) => {
                      const isFullySelected = isCategoryFullySelected(category);
                      const isPartiallySelected =
                        isCategoryPartiallySelected(category);

                      return (
                        <AccordionItem key={category} value={category}>
                          <AccordionTrigger className="hover:no-underline">
                            <div className="flex items-center gap-2">
                              <Checkbox
                                checked={isFullySelected}
                                onCheckedChange={(checked) =>
                                  toggleCategoryPermissions(
                                    category,
                                    checked as boolean
                                  )
                                }
                                onClick={(e) => e.stopPropagation()}
                                className={
                                  isPartiallySelected && !isFullySelected
                                    ? 'data-[state=checked]:bg-gray-400'
                                    : ''
                                }
                              />
                              <span className="font-medium capitalize">
                                {category.replace('_', ' ')}
                              </span>
                              <Badge variant="secondary" className="ml-2">
                                {perms.length}
                              </Badge>
                            </div>
                          </AccordionTrigger>
                          <AccordionContent>
                            <div className="space-y-2 pl-8 pt-2">
                              {perms.map((permission) => (
                                <div
                                  key={permission.id}
                                  className="flex items-start gap-2"
                                >
                                  <Checkbox
                                    id={`perm-${permission.id}`}
                                    checked={formData.permissions.includes(
                                      permission.id
                                    )}
                                    onCheckedChange={() =>
                                      togglePermission(permission.id)
                                    }
                                  />
                                  <div className="flex-1">
                                    <Label
                                      htmlFor={`perm-${permission.id}`}
                                      className="font-normal cursor-pointer"
                                    >
                                      {permission.name}
                                    </Label>
                                    <p className="text-xs text-gray-500">
                                      {permission.description}
                                    </p>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </AccordionContent>
                        </AccordionItem>
                      );
                    }
                  )}
                </Accordion>
              </ScrollArea>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsCreateDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={createRoleMutation.isPending}>
                {createRoleMutation.isPending && (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                )}
                Create Role
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Role Dialog */}
      <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto w-[95vw] sm:w-full">
          <DialogHeader>
            <DialogTitle>Edit Role</DialogTitle>
            <DialogDescription>
              Update role details and permissions
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleUpdate} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="edit-name">Role Name (System ID)</Label>
              <Input
                id="edit-name"
                value={formData.name}
                onChange={(e) =>
                  setFormData({ ...formData, name: e.target.value })
                }
                disabled={selectedRole?.isSystem}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="edit-displayName">Display Name</Label>
              <Input
                id="edit-displayName"
                value={formData.displayName}
                onChange={(e) =>
                  setFormData({ ...formData, displayName: e.target.value })
                }
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="edit-description">Description</Label>
              <Input
                id="edit-description"
                value={formData.description}
                onChange={(e) =>
                  setFormData({ ...formData, description: e.target.value })
                }
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="edit-color">Color</Label>
              <div className="flex items-center gap-3">
                <Input
                  id="edit-color"
                  type="color"
                  value={formData.color}
                  onChange={(e) =>
                    setFormData({ ...formData, color: e.target.value })
                  }
                  className="w-20 h-10"
                />
                <span className="text-sm text-muted-foreground">
                  {formData.color}
                </span>
              </div>
            </div>

            <div className="space-y-2">
              <Label>
                Permissions ({formData.permissions.length} selected)
              </Label>
              <ScrollArea className="h-96 rounded-md border p-4">
                <Accordion type="multiple" className="w-full">
                  {Object.entries(permissionsByCategory).map(
                    ([category, perms]) => {
                      const isFullySelected = isCategoryFullySelected(category);
                      const isPartiallySelected =
                        isCategoryPartiallySelected(category);

                      return (
                        <AccordionItem key={category} value={category}>
                          <AccordionTrigger className="hover:no-underline">
                            <div className="flex items-center gap-2">
                              <Checkbox
                                checked={isFullySelected}
                                onCheckedChange={(checked) =>
                                  toggleCategoryPermissions(
                                    category,
                                    checked as boolean
                                  )
                                }
                                onClick={(e) => e.stopPropagation()}
                                className={
                                  isPartiallySelected && !isFullySelected
                                    ? 'data-[state=checked]:bg-gray-400'
                                    : ''
                                }
                              />
                              <span className="font-medium capitalize">
                                {category.replace('_', ' ')}
                              </span>
                              <Badge variant="secondary" className="ml-2">
                                {perms.length}
                              </Badge>
                            </div>
                          </AccordionTrigger>
                          <AccordionContent>
                            <div className="space-y-2 pl-8 pt-2">
                              {perms.map((permission) => (
                                <div
                                  key={permission.id}
                                  className="flex items-start gap-2"
                                >
                                  <Checkbox
                                    id={`edit-perm-${permission.id}`}
                                    checked={formData.permissions.includes(
                                      permission.id
                                    )}
                                    onCheckedChange={() =>
                                      togglePermission(permission.id)
                                    }
                                  />
                                  <div className="flex-1">
                                    <Label
                                      htmlFor={`edit-perm-${permission.id}`}
                                      className="font-normal cursor-pointer"
                                    >
                                      {permission.name}
                                    </Label>
                                    <p className="text-xs text-gray-500">
                                      {permission.description}
                                    </p>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </AccordionContent>
                        </AccordionItem>
                      );
                    }
                  )}
                </Accordion>
              </ScrollArea>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsEditDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={updateRoleMutation.isPending}>
                {updateRoleMutation.isPending && (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                )}
                Update Role
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Role Dialog */}
      <AlertDialog
        open={isDeleteDialogOpen}
        onOpenChange={setIsDeleteDialogOpen}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Role</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete the role "
              {selectedRole?.displayName}"? This action cannot be undone.
              {selectedRole?.userCount && selectedRole.userCount > 0 && (
                <span className="block mt-2 text-red-600">
                  Warning: This role is currently assigned to{' '}
                  {selectedRole.userCount} user(s).
                </span>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              className="bg-red-600 hover:bg-red-700"
              disabled={deleteRoleMutation.isPending}
            >
              {deleteRoleMutation.isPending && (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              )}
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

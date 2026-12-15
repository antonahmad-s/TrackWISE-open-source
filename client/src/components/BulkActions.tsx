import { useState } from 'react';
import { useMutation, useQueryClient, useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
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
import { useToast } from '@/hooks/use-toast';
import {
  ChevronDown,
  CheckSquare,
  Trash2,
  User,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import { api } from '@/lib/api';

interface BulkActionsProps {
  selectedBugs: string[];
  onClearSelection: () => void;
  onActionComplete?: () => void;
}

type BulkAction = 'status' | 'priority' | 'assignee' | 'delete';

export function BulkActions({
  selectedBugs,
  onClearSelection,
  onActionComplete,
}: BulkActionsProps) {
  const [currentAction, setCurrentAction] = useState<BulkAction | null>(null);
  const [newStatus, setNewStatus] = useState<string>('');
  const [newPriority, setNewPriority] = useState<string>('');
  const [newAssignee, setNewAssignee] = useState<string>('');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  const { toast } = useToast();
  const queryClient = useQueryClient();

  // Fetch users for assignee dropdown
  const { data: usersData } = useQuery({
    queryKey: ['users'],
    queryFn: () => api.getUsers(),
    staleTime: 5 * 60 * 1000, // Cache for 5 minutes
  });

  const users = usersData?.data || [];

  // Fetch parameters for dynamic options
  const { data: parametersData } = useQuery({
    queryKey: ['bug-parameters'],
    queryFn: () => api.getParameters(),
  });

  const statusOptions = parametersData?.data?.find(
    (p: any) => p.field === 'status'
  )?.options || [
    'Open',
    'Feedback',
    'Testing',
    'Dev Done',
    'Need Discussion',
    'Reject',
    'In Progress',
    'Improvement',
    'Duplicate',
    "Can't Reproduce",
    "Won't Fix",
    'Done',
  ];
  const priorityOptions = parametersData?.data?.find(
    (p: any) => p.field === 'priority'
  )?.options || ['critical', 'high', 'medium', 'low'];

  // Bulk update mutation
  const bulkUpdateMutation = useMutation({
    mutationFn: async (data: { field: string; value: string }) => {
      const promises = selectedBugs.map((bugId) =>
        api.updateBug(bugId, { [data.field]: data.value })
      );
      await Promise.all(promises);
    },
    onSuccess: (_, _variables) => {
      queryClient.invalidateQueries({ queryKey: ['bugs'] });
      toast({
        title: 'Success',
        description: `Updated ${selectedBugs.length} bug${
          selectedBugs.length > 1 ? 's' : ''
        }`,
      });
      setCurrentAction(null);
      onClearSelection();
      onActionComplete?.();
    },
    onError: () => {
      toast({
        title: 'Error',
        description: 'Failed to update bugs',
        variant: 'destructive',
      });
    },
  });

  // Bulk delete mutation
  const bulkDeleteMutation = useMutation({
    mutationFn: async () => {
      const promises = selectedBugs.map((bugId) => api.deleteBug(bugId));
      await Promise.all(promises);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['bugs'] });
      toast({
        title: 'Success',
        description: `Deleted ${selectedBugs.length} bug${
          selectedBugs.length > 1 ? 's' : ''
        }`,
      });
      setShowDeleteConfirm(false);
      onClearSelection();
      onActionComplete?.();
    },
    onError: () => {
      toast({
        title: 'Error',
        description: 'Failed to delete bugs',
        variant: 'destructive',
      });
    },
  });

  const handleBulkAction = (action: BulkAction) => {
    if (action === 'delete') {
      setShowDeleteConfirm(true);
    } else {
      setCurrentAction(action);
    }
  };

  const handleConfirmAction = () => {
    switch (currentAction) {
      case 'status':
        if (newStatus) {
          bulkUpdateMutation.mutate({ field: 'status', value: newStatus });
        }
        break;
      case 'priority':
        if (newPriority) {
          bulkUpdateMutation.mutate({ field: 'priority', value: newPriority });
        }
        break;
      case 'assignee':
        if (newAssignee) {
          bulkUpdateMutation.mutate({
            field: 'assigneeId',
            value: newAssignee,
          });
        }
        break;
    }
  };

  const handleConfirmDelete = () => {
    bulkDeleteMutation.mutate();
  };

  if (selectedBugs.length === 0) {
    return null;
  }

  return (
    <>
      <div className="flex items-center gap-3 p-3 bg-muted rounded-lg border">
        <div className="flex items-center gap-2">
          <CheckSquare className="h-4 w-4 text-muted-foreground" />
          <span className="text-sm font-medium">
            {selectedBugs.length} bug{selectedBugs.length > 1 ? 's' : ''}{' '}
            selected
          </span>
        </div>

        <div className="flex items-center gap-2 ml-auto">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" className="min-h-[48px]">
                Bulk Actions
                <ChevronDown className="ml-2 h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => handleBulkAction('status')}>
                <AlertCircle className="mr-2 h-4 w-4" />
                Change Status
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => handleBulkAction('priority')}>
                <AlertCircle className="mr-2 h-4 w-4" />
                Change Priority
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => handleBulkAction('assignee')}>
                <User className="mr-2 h-4 w-4" />
                Change Assignee
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() => handleBulkAction('delete')}
                className="text-destructive"
              >
                <Trash2 className="mr-2 h-4 w-4" />
                Delete Bugs
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <Button
            variant="ghost"
            size="sm"
            onClick={onClearSelection}
            className="min-h-[48px]"
          >
            Clear Selection
          </Button>
        </div>
      </div>

      {/* Status Change Dialog */}
      <Dialog
        open={currentAction === 'status'}
        onOpenChange={() => setCurrentAction(null)}
      >
        <DialogContent className="sm:max-w-[425px] w-[calc(100vw-2rem)] max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Change Status</DialogTitle>
            <DialogDescription>
              Update status for {selectedBugs.length} selected bug
              {selectedBugs.length > 1 ? 's' : ''}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>New Status</Label>
              <Select value={newStatus} onValueChange={setNewStatus}>
                <SelectTrigger>
                  <SelectValue placeholder="Select status" />
                </SelectTrigger>
                <SelectContent>
                  {statusOptions.map((status: string) => (
                    <SelectItem key={status} value={status}>
                      {status
                        .split('_')
                        .map(
                          (word) => word.charAt(0).toUpperCase() + word.slice(1)
                        )
                        .join(' ')}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="rounded-lg bg-muted p-3">
              <p className="text-sm text-muted-foreground">
                This will update the status of all selected bugs to the chosen
                value.
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCurrentAction(null)}>
              Cancel
            </Button>
            <Button
              onClick={handleConfirmAction}
              disabled={!newStatus || bulkUpdateMutation.isPending}
            >
              {bulkUpdateMutation.isPending && (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              )}
              Update {selectedBugs.length} Bug
              {selectedBugs.length > 1 ? 's' : ''}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Priority Change Dialog */}
      <Dialog
        open={currentAction === 'priority'}
        onOpenChange={() => setCurrentAction(null)}
      >
        <DialogContent className="sm:max-w-[425px] w-[calc(100vw-2rem)] max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Change Priority</DialogTitle>
            <DialogDescription>
              Update priority for {selectedBugs.length} selected bug
              {selectedBugs.length > 1 ? 's' : ''}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>New Priority</Label>
              <Select value={newPriority} onValueChange={setNewPriority}>
                <SelectTrigger>
                  <SelectValue placeholder="Select priority" />
                </SelectTrigger>
                <SelectContent>
                  {priorityOptions.map((priority: string) => (
                    <SelectItem key={priority} value={priority}>
                      {priority.charAt(0).toUpperCase() + priority.slice(1)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="rounded-lg bg-muted p-3">
              <p className="text-sm text-muted-foreground">
                This will update the priority of all selected bugs to the chosen
                value.
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCurrentAction(null)}>
              Cancel
            </Button>
            <Button
              onClick={handleConfirmAction}
              disabled={!newPriority || bulkUpdateMutation.isPending}
            >
              {bulkUpdateMutation.isPending && (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              )}
              Update {selectedBugs.length} Bug
              {selectedBugs.length > 1 ? 's' : ''}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Assignee Change Dialog */}
      <Dialog
        open={currentAction === 'assignee'}
        onOpenChange={() => setCurrentAction(null)}
      >
        <DialogContent className="sm:max-w-[425px] w-[calc(100vw-2rem)] max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Change Assignee</DialogTitle>
            <DialogDescription>
              Assign {selectedBugs.length} selected bug
              {selectedBugs.length > 1 ? 's' : ''} to a user
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>New Assignee</Label>
              <Select value={newAssignee} onValueChange={setNewAssignee}>
                <SelectTrigger>
                  <SelectValue placeholder="Select assignee" />
                </SelectTrigger>
                <SelectContent>
                  {users.map((user) => (
                    <SelectItem key={user.id} value={user.id}>
                      {user.fullName || user.username} ({user.role})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="rounded-lg bg-muted p-3">
              <p className="text-sm text-muted-foreground">
                This will assign all selected bugs to the chosen user.
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCurrentAction(null)}>
              Cancel
            </Button>
            <Button
              onClick={handleConfirmAction}
              disabled={!newAssignee || bulkUpdateMutation.isPending}
            >
              {bulkUpdateMutation.isPending && (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              )}
              Assign {selectedBugs.length} Bug
              {selectedBugs.length > 1 ? 's' : ''}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <AlertDialog open={showDeleteConfirm} onOpenChange={setShowDeleteConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Delete {selectedBugs.length} Bug
              {selectedBugs.length > 1 ? 's' : ''}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This action cannot be undone. This will permanently delete the
              selected bugs and all associated comments and attachments.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="rounded-lg border p-3 bg-destructive/10">
            <div className="flex items-center gap-2 text-destructive">
              <AlertCircle className="h-4 w-4" />
              <span className="text-sm font-medium">
                {selectedBugs.length} bug{selectedBugs.length > 1 ? 's' : ''}{' '}
                will be permanently deleted
              </span>
            </div>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={bulkDeleteMutation.isPending}
            >
              {bulkDeleteMutation.isPending && (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              )}
              Delete {selectedBugs.length} Bug
              {selectedBugs.length > 1 ? 's' : ''}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

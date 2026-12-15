import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeSanitize from 'rehype-sanitize';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { commentApi, type CommentHistoryEntry } from '@/lib/commentApi';
import { formatDistanceToNow } from 'date-fns';
import {
  MoreVertical,
  Edit2,
  Trash2,
  History,
  Clock,
  User,
  Loader2,
  Eye,
  Code,
} from 'lucide-react';

interface CommentItemProps {
  comment: {
    id: string;
    bugId: string;
    content: string;
    createdAt: string;
    updatedAt?: string;
    editCount?: number;
    user?: {
      id: string;
      name: string;
    };
    editor?: {
      id: string;
      fullName: string;
    };
  };
  currentUserId?: string;
  onCommentUpdated?: () => void;
}

export function CommentItem({
  comment,
  currentUserId,
  onCommentUpdated,
}: CommentItemProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [isEditing, setIsEditing] = useState(false);
  const [editedContent, setEditedContent] = useState(comment.content);
  const [showHistory, setShowHistory] = useState(false);

  const isOwnComment = currentUserId === comment.user?.id;

  // Fetch comment history
  const { data: historyData, isLoading: isHistoryLoading } = useQuery({
    queryKey: ['comment-history', comment.id],
    queryFn: () => commentApi.getCommentHistory(comment.id),
    enabled: showHistory,
  });

  const history = historyData?.data || [];

  // Update comment mutation
  const updateMutation = useMutation({
    mutationFn: (content: string) =>
      commentApi.updateComment(comment.id, content),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['comments', comment.bugId] });
      queryClient.invalidateQueries({ queryKey: ['activity', comment.bugId] });
      setIsEditing(false);
      onCommentUpdated?.();
      toast({
        title: 'Comment updated',
        description: 'Your comment has been updated successfully.',
      });
    },
    onError: () => {
      toast({
        title: 'Error',
        description: 'Failed to update comment.',
        variant: 'destructive',
      });
    },
  });

  // Delete comment mutation
  const deleteMutation = useMutation({
    mutationFn: () => commentApi.deleteComment(comment.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['comments', comment.bugId] });
      queryClient.invalidateQueries({ queryKey: ['activity', comment.bugId] });
      onCommentUpdated?.();
      toast({
        title: 'Comment deleted',
        description: 'Your comment has been deleted.',
      });
    },
    onError: () => {
      toast({
        title: 'Error',
        description: 'Failed to delete comment.',
        variant: 'destructive',
      });
    },
  });

  const getInitials = (name: string) => {
    return name
      .split(' ')
      .map((n) => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2);
  };

  const formatDate = (dateString: string) => {
    try {
      const date = new Date(dateString);
      return formatDistanceToNow(date, { addSuffix: true });
    } catch {
      return 'Unknown time';
    }
  };

  const handleSaveEdit = () => {
    if (!editedContent.trim()) {
      toast({
        title: 'Error',
        description: 'Comment cannot be empty.',
        variant: 'destructive',
      });
      return;
    }
    updateMutation.mutate(editedContent);
  };

  const handleCancelEdit = () => {
    setEditedContent(comment.content);
    setIsEditing(false);
  };

  return (
    <>
      <div className="flex items-start gap-3">
        <Avatar className="h-8 w-8">
          <AvatarFallback className="text-xs">
            {getInitials(comment.user?.name || 'Unknown')}
          </AvatarFallback>
        </Avatar>

        <div className="flex-1 space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-semibold">
              {comment.user?.name || 'Unknown'}
            </span>
            <span className="text-xs text-muted-foreground">
              {formatDate(comment.createdAt)}
            </span>

            {/* Show edited badge if comment was edited */}
            {comment.editCount && comment.editCount > 0 && (
              <Badge
                variant="secondary"
                className="text-xs cursor-pointer hover:bg-secondary/80"
                onClick={() => setShowHistory(true)}
              >
                <History className="h-3 w-3 mr-1" />
                Edited {comment.editCount}{' '}
                {comment.editCount === 1 ? 'time' : 'times'}
              </Badge>
            )}
          </div>

          {isEditing ? (
            <div className="space-y-2">
              <Textarea
                value={editedContent}
                onChange={(e) => setEditedContent(e.target.value)}
                rows={5}
                className="text-sm"
                placeholder="Edit your comment..."
              />
              <div className="flex gap-2">
                <Button
                  size="sm"
                  onClick={handleSaveEdit}
                  disabled={updateMutation.isPending}
                >
                  {updateMutation.isPending && (
                    <Loader2 className="h-3 w-3 mr-1 animate-spin" />
                  )}
                  Save
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleCancelEdit}
                  disabled={updateMutation.isPending}
                >
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <div className="text-sm prose prose-sm dark:prose-invert max-w-none">
              <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                rehypePlugins={[rehypeSanitize]}
              >
                {comment.content}
              </ReactMarkdown>
            </div>
          )}

          {/* Show who last edited */}
          {comment.editor && !isEditing && (
            <p className="text-xs text-muted-foreground italic">
              Last edited by {comment.editor.fullName}
            </p>
          )}
        </div>

        {/* Actions menu - only show for own comments */}
        {isOwnComment && !isEditing && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" className="h-8 w-8 p-0">
                <MoreVertical className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => setIsEditing(true)}>
                <Edit2 className="h-4 w-4 mr-2" />
                Edit
              </DropdownMenuItem>
              {comment.editCount && comment.editCount > 0 && (
                <DropdownMenuItem onClick={() => setShowHistory(true)}>
                  <History className="h-4 w-4 mr-2" />
                  View History
                </DropdownMenuItem>
              )}
              <DropdownMenuItem
                onClick={() => deleteMutation.mutate()}
                className="text-destructive"
              >
                <Trash2 className="h-4 w-4 mr-2" />
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>

      {/* Comment History Dialog */}
      <Dialog open={showHistory} onOpenChange={setShowHistory}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Comment Edit History</DialogTitle>
            <DialogDescription>
              View all changes made to this comment
            </DialogDescription>
          </DialogHeader>

          {isHistoryLoading ? (
            <div className="flex justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : (
            <div className="space-y-4">
              {history.map((entry: CommentHistoryEntry, index: number) => (
                <div
                  key={entry.id}
                  className="border-l-2 border-muted pl-4 py-2 space-y-2"
                >
                  <div className="flex items-center gap-2 text-sm">
                    <User className="h-4 w-4 text-muted-foreground" />
                    <span className="font-medium">
                      {entry.user?.fullName || 'Unknown User'}
                    </span>
                    <Badge
                      variant={
                        entry.action === 'created'
                          ? 'default'
                          : entry.action === 'edited'
                          ? 'secondary'
                          : 'destructive'
                      }
                    >
                      {entry.action}
                    </Badge>
                    <span className="text-muted-foreground flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {formatDate(entry.createdAt)}
                    </span>
                  </div>

                  {entry.action === 'edited' && (
                    <div className="space-y-2">
                      {entry.contentBefore && (
                        <div className="bg-destructive/10 p-3 rounded-md">
                          <p className="text-xs font-medium text-destructive mb-1">
                            Previous Version:
                          </p>
                          <p className="text-sm text-muted-foreground whitespace-pre-wrap line-through">
                            {entry.contentBefore}
                          </p>
                        </div>
                      )}
                      {entry.contentAfter && (
                        <div className="bg-green-500/10 p-3 rounded-md">
                          <p className="text-xs font-medium text-green-600 dark:text-green-400 mb-1">
                            New Version:
                          </p>
                          <p className="text-sm whitespace-pre-wrap">
                            {entry.contentAfter}
                          </p>
                        </div>
                      )}
                    </div>
                  )}

                  {entry.action === 'created' && entry.contentAfter && (
                    <div className="bg-muted p-3 rounded-md">
                      <p className="text-sm whitespace-pre-wrap">
                        {entry.contentAfter}
                      </p>
                    </div>
                  )}

                  {entry.action === 'deleted' && entry.contentBefore && (
                    <div className="bg-destructive/10 p-3 rounded-md">
                      <p className="text-xs font-medium text-destructive mb-1">
                        Deleted Content:
                      </p>
                      <p className="text-sm text-muted-foreground whitespace-pre-wrap line-through">
                        {entry.contentBefore}
                      </p>
                    </div>
                  )}
                </div>
              ))}

              {history.length === 0 && (
                <p className="text-center text-sm text-muted-foreground py-8">
                  No history available
                </p>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

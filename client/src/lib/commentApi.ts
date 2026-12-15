import { apiClient } from './client';

export interface CommentHistoryEntry {
  id: string;
  commentId: string;
  userId: string;
  action: 'created' | 'edited' | 'deleted';
  contentBefore: string | null;
  contentAfter: string | null;
  createdAt: string;
  user?: {
    id: string;
    username: string;
    fullName: string;
    avatarUrl?: string;
  };
}

export const commentApi = {
  updateComment: async (commentId: string, content: string) => {
    const response = await apiClient.patch(`/api/comments/${commentId}`, {
      content,
    });
    return response.data;
  },

  deleteComment: async (commentId: string) => {
    const response = await apiClient.delete(`/api/comments/${commentId}`);
    return response.data;
  },

  getCommentHistory: async (commentId: string) => {
    const response = await apiClient.get<{
      success: boolean;
      data: CommentHistoryEntry[];
    }>(`/api/comments/${commentId}/history`);
    return response.data;
  },
};

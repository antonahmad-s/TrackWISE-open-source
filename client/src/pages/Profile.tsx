import { useState, ChangeEvent } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { formatDistanceFromNow } from '@/lib/date';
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
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { useToast } from '@/hooks/use-toast';
import {
  User as UserIcon,
  Mail,
  Shield,
  Briefcase,
  Camera,
  Save,
  Loader2,
  Lock,
  MessageCircle,
} from 'lucide-react';
import { api } from '@/lib/api';
import type { User, Bug } from '@/types/profile.types';
import {
  getRoleLabel,
  getRoleColor,
  API_BASE_URL,
} from '@/constants/profile.constants';
import { ImageCropDialog } from '@/components/ImageCropDialog';
import { useAuth } from '@/contexts/AuthContext';

export default function Profile() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { checkAuth } = useAuth();
  const [isEditing, setIsEditing] = useState(false);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [cropDialogOpen, setCropDialogOpen] = useState(false);
  const [selectedImageUrl, setSelectedImageUrl] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    fullName: '',
    email: '',
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });

  // Fetch current user
  const { data: user, isLoading: userLoading } = useQuery({
    queryKey: ['/me'],
    queryFn: async (): Promise<User> => {
      const response = await api.getCurrentUser();
      if (!response.success || !response.data) {
        throw new Error(response.message || 'Failed to fetch user');
      }
      const userData = response.data;
      return {
        ...userData,
        createdAt:
          userData.createdAt instanceof Date
            ? userData.createdAt.toISOString()
            : userData.createdAt,
        role: userData.role as string,
      } as User;
    },
  });

  // Fetch user's bugs
  const { data: userBugsResponse } = useQuery<Bug[]>({
    queryKey: ['/api/bugs', { assignee: user?.id }],
    queryFn: async () => {
      if (!user?.id) return [];
      const response = await api.getBugs({ assignee: user.id });
      if (!response.success)
        throw new Error(response.message || 'Failed to fetch bugs');
      return response.data || [];
    },
    enabled: !!user,
  });

  // Handle both array and object response formats
  const userBugs = userBugsResponse || [];

  // Get unique projects
  const projects = Array.from(
    new Set(userBugs.map((bug: Bug) => bug.projectName).filter(Boolean))
  ) as string[];

  // Update profile mutation
  const updateProfileMutation = useMutation({
    mutationFn: async (data: { fullName?: string; email?: string }) => {
      return await api.updateProfile(data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/me'] });
      setIsEditing(false);
      toast({
        title: 'Success',
        description: 'Profile updated successfully',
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

  // Change password mutation
  const changePasswordMutation = useMutation({
    mutationFn: async (data: {
      currentPassword: string;
      newPassword: string;
    }) => {
      return await api.changePassword(data);
    },
    onSuccess: () => {
      setFormData({
        ...formData,
        currentPassword: '',
        newPassword: '',
        confirmPassword: '',
      });
      toast({
        title: 'Success',
        description: 'Password changed successfully',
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

  const handleEditToggle = () => {
    if (!isEditing && user) {
      setFormData({
        fullName: user.fullName || '',
        email: user.email,
        currentPassword: '',
        newPassword: '',
        confirmPassword: '',
      });
    }
    setIsEditing(!isEditing);
  };

  const handleSaveProfile = () => {
    const updates: { fullName?: string; email?: string } = {};
    if (formData.fullName !== user?.fullName) {
      updates.fullName = formData.fullName;
    }
    if (formData.email !== user?.email) {
      updates.email = formData.email;
    }

    if (Object.keys(updates).length > 0) {
      updateProfileMutation.mutate(updates);
    } else {
      setIsEditing(false);
    }
  };

  const handleChangePassword = () => {
    if (formData.newPassword !== formData.confirmPassword) {
      toast({
        title: 'Error',
        description: 'Passwords do not match',
        variant: 'destructive',
      });
      return;
    }

    if (formData.newPassword.length < 6) {
      toast({
        title: 'Error',
        description: 'Password must be at least 6 characters',
        variant: 'destructive',
      });
      return;
    }

    changePasswordMutation.mutate({
      currentPassword: formData.currentPassword,
      newPassword: formData.newPassword,
    });
  };

  const handlePhotoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Validate file type
    if (!file.type.startsWith('image/')) {
      toast({
        title: 'Error',
        description: 'Please select an image file',
        variant: 'destructive',
      });
      return;
    }

    // Validate file size (max 5MB)
    if (file.size > 5 * 1024 * 1024) {
      toast({
        title: 'Error',
        description: 'Image size must be less than 5MB',
        variant: 'destructive',
      });
      return;
    }

    // Create preview URL for cropping
    const imageUrl = URL.createObjectURL(file);
    setSelectedImageUrl(imageUrl);
    setCropDialogOpen(true);

    // Reset file input
    e.target.value = '';
  };

  const handleCropComplete = async (croppedImageBlob: Blob) => {
    setIsUploadingPhoto(true);

    try {
      // Convert blob to file
      const croppedFile = new File([croppedImageBlob], 'profile-photo.jpg', {
        type: 'image/jpeg',
      });

      // Upload cropped photo using API client
      await api.uploadProfilePhoto(croppedFile);

      // Force refetch user data (bypass cache)
      await queryClient.invalidateQueries({ queryKey: ['/me'] });
      await queryClient.refetchQueries({ queryKey: ['/me'] });

      // Refresh AuthContext user state to update sidebar
      await checkAuth();

      toast({
        title: 'Success',
        description: 'Profile photo updated successfully',
      });

      // Close crop dialog
      setCropDialogOpen(false);
      setSelectedImageUrl(null);
    } catch (error: unknown) {
      toast({
        title: 'Error',
        description:
          error instanceof Error ? error.message : 'Failed to upload photo',
        variant: 'destructive',
      });
    } finally {
      setIsUploadingPhoto(false);
    }
  };

  const handleCloseCropDialog = () => {
    if (selectedImageUrl) {
      URL.revokeObjectURL(selectedImageUrl);
    }
    setCropDialogOpen(false);
    setSelectedImageUrl(null);
  };

  const getInitials = (name: string) => {
    if (!name) return '?';
    const parts = name.split(' ');
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return name.substring(0, 2).toUpperCase();
  };

  if (userLoading) {
    return (
      <div className="flex h-screen items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex h-screen items-center justify-center">
        <p>User not found</p>
      </div>
    );
  }

  return (
    <div className="container mx-auto p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary text-primary-foreground">
          <UserIcon className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-3xl font-bold">Profile Settings</h1>
          <p className="text-muted-foreground">
            Manage your personal information and preferences
          </p>
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        {/* Left Column - Profile Card */}
        <div className="md:col-span-1 space-y-6">
          <Card>
            <CardHeader className="text-center pb-4">
              <div className="flex justify-center mb-4">
                <div className="relative group">
                  <Avatar className="h-24 w-24">
                    <AvatarImage
                      src={
                        user.profilePicture
                          ? `${API_BASE_URL}${user.profilePicture}`
                          : undefined
                      }
                    />
                    <AvatarFallback className="text-2xl">
                      {getInitials(user.fullName || user.username)}
                    </AvatarFallback>
                  </Avatar>
                  {/* Overlay button - shown inside the avatar, transparent */}
                  <label
                    htmlFor="photo-upload"
                    className="absolute inset-0 flex items-center justify-center bg-black/0 hover:bg-black/40 rounded-full transition-all cursor-pointer group-hover:bg-black/40"
                  >
                    <div className="opacity-0 group-hover:opacity-100 transition-opacity">
                      {isUploadingPhoto ? (
                        <Loader2 className="h-6 w-6 text-white animate-spin" />
                      ) : (
                        <Camera className="h-6 w-6 text-white" />
                      )}
                    </div>
                  </label>
                  <input
                    id="photo-upload"
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handlePhotoUpload}
                    disabled={isUploadingPhoto}
                  />
                </div>
              </div>
              <CardTitle>{user.fullName || user.username}</CardTitle>
              <CardDescription>@{user.username}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center gap-2">
                <Mail className="h-4 w-4 text-muted-foreground flex-shrink-0" />
                <span className="text-sm break-all">{user.email}</span>
              </div>
              <div className="flex items-center gap-2">
                <Shield className="h-4 w-4 text-muted-foreground flex-shrink-0" />
                <Badge
                  className={`${getRoleColor(
                    user.role,
                    user.roleColor
                  )} whitespace-nowrap`}
                >
                  {getRoleLabel(user.role, user.roleLabel)}
                </Badge>
              </div>
              {(user.telegramUsername ||
                user.telegramChatId ||
                user.telegramUserId) && (
                <>
                  <Separator />
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                      Telegram Integration
                    </p>
                    {user.telegramUsername && (
                      <div className="flex items-center gap-2">
                        <MessageCircle className="h-4 w-4 text-muted-foreground flex-shrink-0" />
                        <span className="text-sm break-all">
                          @{user.telegramUsername}
                        </span>
                      </div>
                    )}
                    {user.telegramChatId && (
                      <div className="flex items-start gap-2">
                        <MessageCircle className="h-4 w-4 text-muted-foreground flex-shrink-0 mt-0.5" />
                        <div className="flex-1 min-w-0">
                          <p className="text-xs text-muted-foreground">
                            Chat ID
                          </p>
                          <p className="text-sm font-mono break-all">
                            {user.telegramChatId}
                          </p>
                        </div>
                      </div>
                    )}
                    {user.telegramUserId && (
                      <div className="flex items-start gap-2">
                        <MessageCircle className="h-4 w-4 text-muted-foreground flex-shrink-0 mt-0.5" />
                        <div className="flex-1 min-w-0">
                          <p className="text-xs text-muted-foreground">
                            User ID
                          </p>
                          <p className="text-sm font-mono break-all">
                            {user.telegramUserId}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                </>
              )}
              <Separator />
              <div className="space-y-2 text-sm">
                <p className="text-muted-foreground">
                  Member since:{' '}
                  <span className="text-foreground font-medium">
                    {user.createdAt
                      ? formatDistanceFromNow(user.createdAt)
                      : 'Unknown'}
                  </span>
                </p>
              </div>
            </CardContent>
          </Card>

          {/* Projects Card */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Briefcase className="h-5 w-5" />
                Projects
              </CardTitle>
              <CardDescription>Projects you're working on</CardDescription>
            </CardHeader>
            <CardContent>
              {projects.length > 0 ? (
                <div className="space-y-2">
                  {projects.map((project: string) => (
                    <div
                      key={project}
                      className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-lg border p-3"
                    >
                      <span className="font-medium">{project}</span>
                      <Badge
                        variant="outline"
                        className="self-start sm:ml-auto sm:self-center"
                      >
                        {
                          userBugs.filter((b: Bug) => b.projectName === project)
                            .length
                        }{' '}
                        bugs
                      </Badge>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground text-center py-4">
                  No projects assigned yet
                </p>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right Column - Edit Forms */}
        <div className="md:col-span-2 space-y-6">
          {/* Personal Information */}
          <Card>
            <CardHeader>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <CardTitle>Personal Information</CardTitle>
                  <CardDescription>
                    Update your personal details
                  </CardDescription>
                </div>
                {!isEditing ? (
                  <Button
                    onClick={handleEditToggle}
                    className="w-full sm:w-auto"
                  >
                    Edit
                  </Button>
                ) : (
                  <div className="flex gap-2 w-full sm:w-auto">
                    <Button
                      variant="outline"
                      onClick={() => setIsEditing(false)}
                      className="flex-1 sm:flex-none"
                    >
                      Cancel
                    </Button>
                    <Button
                      onClick={handleSaveProfile}
                      disabled={updateProfileMutation.isPending}
                      className="flex-1 sm:flex-none"
                    >
                      {updateProfileMutation.isPending && (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      )}
                      <Save className="mr-2 h-4 w-4" />
                      Save
                    </Button>
                  </div>
                )}
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 grid-cols-1 md:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="username">Username</Label>
                  <Input
                    id="username"
                    value={user.username}
                    disabled
                    className="bg-muted w-full"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="fullName">Full Name</Label>
                  <Input
                    id="fullName"
                    value={isEditing ? formData.fullName : user.fullName || ''}
                    onChange={(e) =>
                      setFormData({ ...formData, fullName: e.target.value })
                    }
                    disabled={!isEditing}
                    className="w-full"
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  type="email"
                  value={isEditing ? formData.email : user.email}
                  onChange={(e) =>
                    setFormData({ ...formData, email: e.target.value })
                  }
                  disabled={!isEditing}
                  className="w-full"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="role">Role</Label>
                <Input
                  id="role"
                  value={getRoleLabel(user.role, user.roleLabel)}
                  disabled
                  className="bg-muted w-full"
                />
                <p className="text-xs text-muted-foreground">
                  Contact an administrator to change your role
                </p>
              </div>
            </CardContent>
          </Card>

          {/* Change Password */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Lock className="h-5 w-5" />
                Change Password
              </CardTitle>
              <CardDescription>
                Update your password to keep your account secure
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="currentPassword">Current Password</Label>
                <Input
                  id="currentPassword"
                  type="password"
                  value={formData.currentPassword}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      currentPassword: e.target.value,
                    })
                  }
                  placeholder="Enter current password"
                  className="w-full"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="newPassword">New Password</Label>
                <Input
                  id="newPassword"
                  type="password"
                  value={formData.newPassword}
                  onChange={(e) =>
                    setFormData({ ...formData, newPassword: e.target.value })
                  }
                  placeholder="Enter new password"
                  className="w-full"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="confirmPassword">Confirm New Password</Label>
                <Input
                  id="confirmPassword"
                  type="password"
                  value={formData.confirmPassword}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      confirmPassword: e.target.value,
                    })
                  }
                  placeholder="Confirm new password"
                  className="w-full"
                />
              </div>
              <Button
                onClick={handleChangePassword}
                disabled={
                  !formData.currentPassword ||
                  !formData.newPassword ||
                  !formData.confirmPassword ||
                  changePasswordMutation.isPending
                }
              >
                {changePasswordMutation.isPending && (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                )}
                Change Password
              </Button>
            </CardContent>
          </Card>

          {/* Statistics */}
          <Card>
            <CardHeader>
              <CardTitle>Your Statistics</CardTitle>
              <CardDescription>Overview of your bug activity</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid gap-4 md:grid-cols-3">
                <div className="space-y-2">
                  <p className="text-sm font-medium text-muted-foreground">
                    Total Bugs
                  </p>
                  <p className="text-2xl font-bold">{userBugs.length}</p>
                </div>
                <div className="space-y-2">
                  <p className="text-sm font-medium text-muted-foreground">
                    Active Bugs
                  </p>
                  <p className="text-2xl font-bold">
                    {
                      userBugs.filter(
                        (b: Bug) =>
                          b.status !== 'resolved' && b.status !== 'closed'
                      ).length
                    }
                  </p>
                </div>
                <div className="space-y-2">
                  <p className="text-sm font-medium text-muted-foreground">
                    Projects
                  </p>
                  <p className="text-2xl font-bold">{projects.length}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Image Crop Dialog */}
      {selectedImageUrl && (
        <ImageCropDialog
          open={cropDialogOpen}
          imageUrl={selectedImageUrl}
          onClose={handleCloseCropDialog}
          onCropComplete={handleCropComplete}
          isUploading={isUploadingPhoto}
        />
      )}
    </div>
  );
}

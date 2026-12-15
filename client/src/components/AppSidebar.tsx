import {
  Bug,
  Home,
  BarChart3,
  Settings,
  Plus,
  LogOut,
  User,
  AlertCircle,
  ListChecks,
  Shield,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarHeader,
  SidebarFooter,
  useSidebar,
} from '@/components/ui/sidebar';
import { Link, useLocation } from 'wouter';
import { useMemo, useCallback } from 'react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { NotificationDropdown } from './NotificationDropdown';
import Logo from '@/assets/Logo-TrackWISE.webp';
import {
  canCreateBugs,
  canViewReports,
  canViewSecurity,
  type User as PermissionUser,
} from '@/lib/permissions';

interface MenuItem {
  title: string;
  url: string;
  icon: LucideIcon;
}

const MENU_ITEMS: ReadonlyArray<MenuItem> = [
  {
    title: 'Dashboard',
    url: '/',
    icon: Home,
  },
  {
    title: 'All Bugs',
    url: '/bugs',
    icon: Bug,
  },
  {
    title: 'Reports',
    url: '/reports',
    icon: BarChart3,
  },
  {
    title: 'Security',
    url: '/admin/security',
    icon: Shield,
  },
  {
    title: 'Settings',
    url: '/settings',
    icon: Settings,
  },
];

const toTestId = (title: string) =>
  `link-${title
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '')}`;

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5002';

const getProfilePictureUrl = (
  profilePicture: string | null | undefined
): string | undefined => {
  if (!profilePicture) return undefined;

  // If already a full URL, return as-is
  if (
    profilePicture.startsWith('http://') ||
    profilePicture.startsWith('https://')
  ) {
    return profilePicture;
  }

  // Convert relative path to full URL
  return `${API_BASE_URL}${profilePicture.startsWith('/') ? '' : '/'}${profilePicture}`;
};

export function AppSidebar() {
  const [location, setLocation] = useLocation();
  const { user, logout } = useAuth();
  const { isMobile, setOpenMobile } = useSidebar();
  const { toast } = useToast();

  const closeSidebarIfMobile = useCallback(() => {
    if (isMobile) {
      setOpenMobile(false);
    }
  }, [isMobile, setOpenMobile]);

  const handleLogout = useCallback(async () => {
    closeSidebarIfMobile();
    try {
      // Pass false for single-device logout (user-initiated manual logout)
      await logout(false);
      // Redirect to login page after successful logout using wouter
      setLocation('/login');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error';
      toast({
        title: 'Logout failed',
        description: message,
        variant: 'destructive',
      });
    }
  }, [closeSidebarIfMobile, logout, setLocation, toast]);

  const userInitials = useMemo(() => {
    const full = user?.fullName?.trim();
    if (full) {
      const parts = full.split(/\s+/).filter(Boolean);
      const first = parts[0]?.[0] ?? '';
      const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '';
      const initial = `${first}${last}`.toUpperCase();
      if (initial) return initial;
    }
    return user?.username?.[0]?.toUpperCase() ?? '?';
  }, [user]);

  const filteredMenuItems = useMemo(() => {
    return MENU_ITEMS.filter((item) => {
      if (item.title === 'Reports') {
        return canViewReports(user as PermissionUser | null);
      }
      if (item.title === 'Security') {
        // Only admin and superadmin can see Security menu
        return canViewSecurity(user as PermissionUser | null);
      }
      if (item.title === 'Settings') {
        // All authenticated users can access settings (for email/telegram)
        // Even if they can't manage global settings
        return true;
      }
      return true;
    });
  }, [user]);

  return (
    <Sidebar>
      <SidebarHeader className="p-4">
        <div className="flex  items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-40 items-center justify-center rounded-md">
              <img
                src={Logo}
                alt="TrackWise logo"
                className="h-40 w-40 object-contain"
              />
            </div>
            {/* <div
              className="flex h-8 w-40 items-center justify-center gap-2 select-none rounded-md"
              aria-label="TrackWise logo"
            >
              <img
                src={Logo}
                alt="TrackWise logo"
                className="h-8 w-auto sm:h-10 md:h-12 lg:h-14 object-contain"
              />
            </div> */}
            {/* <div className="flex flex-col">
              <span className="text-lg font-bold">TrackWise</span>
              <span className="text-xs text-muted-foreground">v1.0.0</span>
            </div> */}
          </div>
          <div className="flex items-center gap-2">
            <NotificationDropdown />
          </div>
        </div>
      </SidebarHeader>

      <SidebarContent className="px-2">
        <SidebarGroup className="mb-2">
          {canCreateBugs(user as PermissionUser | null) && (
            <div className="px-2 mb-2">
              <Link href="/bugs/new" onClick={closeSidebarIfMobile}>
                <Button className="w-full" data-testid="button-create-bug">
                  <Plus className="h-4 w-4 mr-2" />
                  New Bug Report
                </Button>
              </Link>
            </div>
          )}
        </SidebarGroup>

        <SidebarGroup className="mb-2">
          <SidebarGroupLabel>Navigation</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {filteredMenuItems.map((item) => (
                <SidebarMenuItem key={item.title}>
                  <SidebarMenuButton
                    asChild
                    isActive={location === item.url}
                    data-testid={toTestId(item.title)}
                  >
                    <Link
                      href={item.url}
                      onClick={closeSidebarIfMobile}
                      aria-current={location === item.url ? 'page' : undefined}
                    >
                      <item.icon className="h-4 w-4" />
                      <span>{item.title}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup>
          <SidebarGroupLabel>Quick Filters</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton asChild data-testid="link-my-bugs">
                  <Link
                    href="/bugs?myBugsOnly=true"
                    onClick={closeSidebarIfMobile}
                    className="flex items-center gap-2 w-full text-left"
                  >
                    <User className="h-4 w-4" />
                    <span>My Bugs</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton asChild data-testid="link-critical-bugs">
                  <Link
                    href="/bugs?priority=critical"
                    onClick={closeSidebarIfMobile}
                    className="flex items-center gap-2 w-full text-left"
                  >
                    <AlertCircle className="h-4 w-4" />
                    <span>Critical</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton asChild data-testid="link-unresolved">
                  <Link
                    href="/bugs?status=new,in_progress,testing"
                    onClick={closeSidebarIfMobile}
                    className="flex items-center gap-2 w-full text-left"
                  >
                    <ListChecks className="h-4 w-4" />
                    <span>Unresolved</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="p-4 border-t">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              className="w-full justify-start gap-2 h-auto py-2"
            >
              <Avatar className="h-8 w-8">
                <AvatarImage
                  src={getProfilePictureUrl(user?.profilePicture)}
                  alt={user?.fullName || user?.username || 'User'}
                />
                <AvatarFallback className="bg-primary text-primary-foreground text-sm">
                  {userInitials}
                </AvatarFallback>
              </Avatar>
              <div className="flex flex-col items-start text-left flex-1 min-w-0">
                <span className="text-sm font-medium truncate w-full">
                  {user?.fullName || user?.username}
                </span>
                <span className="text-xs text-muted-foreground truncate w-full">
                  {user?.role?.toUpperCase() || 'User'}
                </span>
              </div>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel>My Account</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link
                href="/profile"
                className="cursor-pointer"
                onClick={closeSidebarIfMobile}
              >
                <User className="mr-2 h-4 w-4" />
                Profile Settings
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={handleLogout}
              className="cursor-pointer text-destructive"
            >
              <LogOut className="mr-2 h-4 w-4" />
              Log out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarFooter>
    </Sidebar>
  );
}

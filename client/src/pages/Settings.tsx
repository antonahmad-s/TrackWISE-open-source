import React, {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Settings as SettingsIcon,
  Users,
  Shield,
  Bell,
  Sliders,
  ArrowLeft,
  Mail,
  MessageSquare,
  Loader2,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import {
  canManageRoles,
  canManageSettings,
  canManageUsers,
  type User,
} from '@/lib/permissions';
import { Button } from '@/components/ui/button';
import { Link } from 'wouter';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { useMediaQuery } from '@/hooks/useMediaQuery';

// ============================================================================
// TYPE DEFINITIONS
// ============================================================================

interface TabConfig {
  value: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  component: React.LazyExoticComponent<React.ComponentType>;
  canAccess: (user: User | null) => boolean;
  ariaLabel: string;
}

// ============================================================================
// LAZY LOADED COMPONENTS (Code Splitting)
// ============================================================================

const UserManagement = lazy(() =>
  import('@/components/UserManagement').then((mod) => ({
    default: mod.UserManagement,
  }))
);

const RoleManagement = lazy(() =>
  import('@/components/RoleManagement').then((mod) => ({
    default: mod.RoleManagement,
  }))
);

const ParameterManagement = lazy(() =>
  import('@/components/ParameterManagement').then((mod) => ({
    default: mod.ParameterManagement,
  }))
);

const NotificationList = lazy(() =>
  import('@/components/NotificationList').then((mod) => ({
    default: mod.NotificationList,
  }))
);

const EmailNotificationSettings = lazy(() =>
  import('@/components/EmailNotificationSettings').then((mod) => ({
    default: mod.EmailNotificationSettings,
  }))
);

const TelegramNotificationSettings = lazy(() =>
  import('@/components/TelegramNotificationSettings').then((mod) => ({
    default: mod.TelegramNotificationSettings,
  }))
);

// ============================================================================
// LOADING FALLBACK COMPONENT
// ============================================================================

const TabLoadingFallback = () => (
  <Card>
    <CardContent className="flex items-center justify-center py-12">
      <div className="flex flex-col items-center gap-3">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        <p className="text-sm text-muted-foreground">Loading...</p>
      </div>
    </CardContent>
  </Card>
);

// ============================================================================
// TAB CONFIGURATION (Moved outside component - stable reference)
// ============================================================================

const createTabConfig = (_user: User | null): TabConfig[] => [
  {
    value: 'users',
    label: 'Users',
    icon: Users,
    component: UserManagement,
    canAccess: canManageUsers,
    ariaLabel: 'User management settings',
  },
  {
    value: 'roles',
    label: 'Roles',
    icon: Shield,
    component: RoleManagement,
    canAccess: canManageRoles,
    ariaLabel: 'Role and permissions management',
  },
  {
    value: 'parameters',
    label: 'Params',
    icon: Sliders,
    component: ParameterManagement,
    canAccess: canManageSettings,
    ariaLabel: 'System parameters configuration',
  },
  {
    value: 'notifications',
    label: 'Notifications',
    icon: Bell,
    component: NotificationList,
    canAccess: () => true,
    ariaLabel: 'View notification history',
  },
  {
    value: 'email-notifications',
    label: 'Email Notif',
    icon: Mail,
    component: EmailNotificationSettings,
    canAccess: () => true,
    ariaLabel: 'Email notification preferences',
  },
  {
    value: 'telegram-notifications',
    label: 'Telegram',
    icon: MessageSquare,
    component: TelegramNotificationSettings,
    canAccess: () => true,
    ariaLabel: 'Telegram notification preferences',
  },
];

// ============================================================================
// NO ACCESS VIEW COMPONENT (Extracted for clarity)
// ============================================================================

const NoAccessView = () => (
  <div className="container mx-auto p-6 pb-12 space-y-6 max-w-[900px]">
    <header className="flex items-center gap-3">
      <div
        className="flex h-10 w-10 items-center justify-center rounded-lg bg-muted text-muted-foreground"
        aria-hidden="true"
      >
        <SettingsIcon className="h-5 w-5" />
      </div>
      <div>
        <h1 className="text-3xl font-bold">Settings</h1>
        <p className="text-muted-foreground">
          Manage system settings and preferences
        </p>
      </div>
    </header>

    <Card role="alert">
      <CardHeader>
        <CardTitle>Access Restricted</CardTitle>
        <CardDescription>
          Your role doesn't include permission to manage system settings. Please
          contact an administrator if you believe this is an error.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Button variant="outline" className="gap-2" asChild>
          <Link href="/">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to Dashboard
          </Link>
        </Button>
      </CardContent>
    </Card>
  </div>
);

// ============================================================================
// MAIN COMPONENT
// ============================================================================

export default function Settings() {
  const { user } = useAuth();
  const isMobile = useMediaQuery('(max-width: 767px)');

  // Memoize tab configuration only when user changes
  const availableTabs = useMemo(() => {
    const allTabs = createTabConfig(user);
    return allTabs.filter((tab) => tab.canAccess(user));
  }, [user]);

  // Extract initial tab from URL or default to first available
  const getInitialTab = useCallback((): string => {
    if (typeof window === 'undefined')
      return availableTabs[0]?.value ?? 'users';

    const urlParams = new URLSearchParams(window.location.search);
    const tabParam = urlParams.get('tab');

    if (tabParam && availableTabs.some((tab) => tab.value === tabParam)) {
      return tabParam;
    }

    return availableTabs[0]?.value ?? 'users';
  }, [availableTabs]);
  const [activeTab, setActiveTab] = useState<string>(getInitialTab);

  // Sync URL when tab changes (two-way binding)
  const handleTabChange = useCallback((newTab: string) => {
    setActiveTab(newTab);

    const url = new URL(window.location.href);
    url.searchParams.set('tab', newTab);

    window.history.pushState({}, '', url.toString());
  }, []); // Handle browser back/forward navigation
  useEffect(() => {
    const handlePopState = () => {
      const urlParams = new URLSearchParams(window.location.search);
      const tabParam = urlParams.get('tab');

      if (tabParam && availableTabs.some((tab) => tab.value === tabParam)) {
        setActiveTab(tabParam);
      }
    };

    window.addEventListener('popstate', handlePopState);

    return () => window.removeEventListener('popstate', handlePopState);
  }, [availableTabs]); // Validate active tab on available tabs change
  useEffect(() => {
    if (!availableTabs.length) return;

    if (!availableTabs.some((tab) => tab.value === activeTab)) {
      handleTabChange(availableTabs[0].value);
    }
  }, [availableTabs, activeTab, handleTabChange]);

  // Early return if no access
  if (!availableTabs.length) {
    return <NoAccessView />;
  }

  return (
    <div className="container mx-auto p-6 pb-12 space-y-6 max-w-[1400px]">
      {/* Header */}
      <header className="flex items-center gap-3">
        <div
          className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary text-primary-foreground"
          aria-hidden="true"
        >
          <SettingsIcon className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-3xl font-bold">Settings</h1>
          <p className="text-muted-foreground">
            Manage system settings and preferences
          </p>
        </div>
      </header>

      {/* Desktop View - Tabs */}
      {!isMobile ? (
        <Tabs
          value={activeTab}
          onValueChange={handleTabChange}
          className="space-y-4"
        >
          <TabsList
            className="grid w-full grid-cols-2 gap-2 sm:grid-cols-6 h-auto p-1"
            aria-label="Settings sections"
          >
            {availableTabs.map((tab) => (
              <TabsTrigger
                key={tab.value}
                value={tab.value}
                className="gap-2 py-2 sm:py-3 flex-col sm:flex-row"
                aria-label={tab.ariaLabel}
              >
                <tab.icon className="h-4 w-4" aria-hidden="true" />
                <span className="text-xs sm:text-sm">{tab.label}</span>
              </TabsTrigger>
            ))}
          </TabsList>

          {availableTabs.map((tab) => (
            <TabsContent
              key={tab.value}
              value={tab.value}
              className="space-y-4"
              tabIndex={0}
            >
              {activeTab === tab.value && (
                <ErrorBoundary
                  fallback={
                    <Card>
                      <CardHeader>
                        <CardTitle>Error Loading Component</CardTitle>
                        <CardDescription>
                          Failed to load {tab.label} settings. Please refresh
                          the page.
                        </CardDescription>
                      </CardHeader>
                    </Card>
                  }
                >
                  <Suspense fallback={<TabLoadingFallback />}>
                    <tab.component />
                  </Suspense>
                </ErrorBoundary>
              )}
            </TabsContent>
          ))}
        </Tabs>
      ) : (
        /* Mobile View - Accordion */
        <Accordion
          type="single"
          collapsible
          value={activeTab}
          onValueChange={(value) => {
            if (value) {
              handleTabChange(value);
            }
          }}
          className="space-y-3"
        >
          {availableTabs.map((tab) => (
            <AccordionItem key={tab.value} value={tab.value}>
              <AccordionTrigger
                className="text-left"
                aria-label={tab.ariaLabel}
              >
                <div className="flex items-center gap-2">
                  <tab.icon className="h-4 w-4" aria-hidden="true" />
                  <span className="text-sm font-semibold">{tab.label}</span>
                </div>
              </AccordionTrigger>
              <AccordionContent className="space-y-4 pt-0">
                {activeTab === tab.value && (
                  <ErrorBoundary
                    fallback={
                      <Card>
                        <CardHeader>
                          <CardTitle>Error Loading Component</CardTitle>
                          <CardDescription>
                            Failed to load {tab.label} settings. Please refresh
                            the page.
                          </CardDescription>
                        </CardHeader>
                      </Card>
                    }
                  >
                    <Suspense fallback={<TabLoadingFallback />}>
                      <tab.component />
                    </Suspense>
                  </ErrorBoundary>
                )}
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      )}
    </div>
  );
}

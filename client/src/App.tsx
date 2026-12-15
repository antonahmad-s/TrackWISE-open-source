import { Suspense, lazy, useEffect } from 'react';
import { Switch, Route, useLocation } from 'wouter';
import { queryClient } from './lib/queryClient';
import { QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar';
import { AppSidebar } from '@/components/AppSidebar';
import { ThemeToggle } from '@/components/ThemeToggle';
import { AuthProvider, getAccessToken } from '@/contexts/AuthContext';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { NetworkErrorBoundary } from '@/components/NetworkErrorBoundary';
import { ErrorProvider } from '@/contexts/ErrorContext';
import { PageLoading } from '@/components/LoadingState';
import { logger } from '@/lib/logger';
import { setAccessTokenGetter } from '@/lib/api';

// Initialize API client with access token getter from AuthContext
setAccessTokenGetter(getAccessToken);

// Lazy load page components for code splitting
const NotFound = lazy(() => import('@/pages/not-found'));
const Dashboard = lazy(() => import('@/pages/Dashboard'));
const BugList = lazy(() => import('@/pages/BugList'));
const BugDetail = lazy(() => import('@/pages/BugDetail'));
const CreateBug = lazy(() => import('@/pages/CreateBug'));
const Reports = lazy(() => import('@/pages/Reports'));
const Settings = lazy(() => import('@/pages/Settings'));
const Profile = lazy(() => import('@/pages/Profile'));
const Login = lazy(() => import('@/pages/Login'));
const Register = lazy(() => import('@/pages/Register'));

// Admin pages
const SecurityDashboard = lazy(() => import('@/pages/admin/SecurityDashboard'));
const SecurityIncidents = lazy(() => import('@/pages/admin/SecurityIncidents'));
const SecuritySettings = lazy(() => import('@/pages/admin/SecuritySettings'));
const AuthLogs = lazy(() => import('@/pages/admin/AuthLogs'));
const EmailTemplates = lazy(() => import('@/pages/admin/EmailTemplates'));
const FileUploadMonitoring = lazy(
  () => import('@/pages/admin/FileUploadMonitoring')
);
const RoleManagementPage = lazy(
  () => import('@/pages/admin/RoleManagementPage')
);
const ApiDocumentation = lazy(() => import('@/pages/admin/ApiDocumentation'));

// Settings pages
const TelegramSettings = lazy(() => import('@/pages/TelegramSettings'));

// Auth pages (password recovery)
const ForgotPassword = lazy(() => import('@/pages/ForgotPassword'));
const ResetPassword = lazy(() => import('@/pages/ResetPassword'));

function Router() {
  return (
    <NetworkErrorBoundary>
      <Suspense fallback={<PageLoading message="Loading page..." />}>
        <Switch>
          <Route path="/login" component={Login} />
          <Route path="/register" component={Register} />
          <Route path="/forgot-password" component={ForgotPassword} />
          <Route path="/reset-password" component={ResetPassword} />
          <Route path="/">
            <ProtectedRoute>
              <Dashboard />
            </ProtectedRoute>
          </Route>
          <Route path="/bugs">
            <ProtectedRoute>
              <BugList />
            </ProtectedRoute>
          </Route>
          <Route path="/bugs/new">
            <ProtectedRoute>
              <CreateBug />
            </ProtectedRoute>
          </Route>
          <Route path="/bugs/:id">
            <ProtectedRoute>
              <BugDetail />
            </ProtectedRoute>
          </Route>
          <Route path="/reports">
            <ProtectedRoute>
              <Reports />
            </ProtectedRoute>
          </Route>
          <Route path="/settings">
            <ProtectedRoute>
              <Settings />
            </ProtectedRoute>
          </Route>
          <Route path="/settings/telegram">
            <ProtectedRoute>
              <TelegramSettings />
            </ProtectedRoute>
          </Route>
          <Route path="/profile">
            <ProtectedRoute>
              <Profile />
            </ProtectedRoute>
          </Route>
          <Route path="/admin/security">
            <ProtectedRoute>
              <SecurityDashboard />
            </ProtectedRoute>
          </Route>
          <Route path="/admin/security/incidents">
            <ProtectedRoute>
              <SecurityIncidents />
            </ProtectedRoute>
          </Route>
          <Route path="/admin/security/settings">
            <ProtectedRoute>
              <SecuritySettings />
            </ProtectedRoute>
          </Route>
          <Route path="/admin/security/auth-logs">
            <ProtectedRoute>
              <AuthLogs />
            </ProtectedRoute>
          </Route>
          <Route path="/admin/email-templates">
            <ProtectedRoute>
              <EmailTemplates />
            </ProtectedRoute>
          </Route>
          <Route path="/admin/uploads">
            <ProtectedRoute>
              <FileUploadMonitoring />
            </ProtectedRoute>
          </Route>
          <Route path="/admin/roles">
            <ProtectedRoute>
              <RoleManagementPage />
            </ProtectedRoute>
          </Route>
          <Route path="/admin/api-docs">
            <ProtectedRoute>
              <ApiDocumentation />
            </ProtectedRoute>
          </Route>
          <Route component={NotFound} />
        </Switch>
      </Suspense>
    </NetworkErrorBoundary>
  );
}

function AppContent() {
  const [location] = useLocation();

  // Check if current route is auth page or 404
  const isAuthPage =
    location === '/login' ||
    location === '/register' ||
    location === '/forgot-password' ||
    location.startsWith('/reset-password');

  // Check if route exists (if not, it's 404)
  const validRoutes = [
    '/login',
    '/register',
    '/forgot-password',
    '/reset-password',
    '/',
    '/bugs',
    '/bugs/new',
    '/reports',
    '/settings',
    '/settings/telegram',
    '/profile',
    '/admin/security',
    '/admin/security/incidents',
    '/admin/security/settings',
    '/admin/security/auth-logs',
    '/admin/email-templates',
    '/admin/uploads',
  ];

  const is404 =
    !validRoutes.includes(location) &&
    !location.startsWith('/bugs/') &&
    !location.startsWith('/admin/security/') &&
    !location.startsWith('/settings/');
  !location.startsWith('/bugs/') && !location.startsWith('/admin/security/');

  const style = {
    '--sidebar-width': '16rem',
  };

  // Determine content based on route
  const renderContent = () => {
    // Show 404 page without sidebar/header
    if (is404) {
      return <Router />;
    }

    // Show auth pages without sidebar/header
    if (isAuthPage) {
      return <Router />;
    }

    // Show app with sidebar/header for authenticated users
    return (
      <SidebarProvider style={style as React.CSSProperties}>
        <div className="flex h-screen w-full">
          <AppSidebar />
          <div className="flex flex-col flex-1 overflow-hidden">
            <header className="flex items-center justify-between h-14 px-4 border-b bg-background sticky top-0 z-50">
              <SidebarTrigger data-testid="button-sidebar-toggle" />
              <ThemeToggle />
            </header>
            <main className="flex-1 overflow-auto p-6">
              <Router />
            </main>
          </div>
        </div>
      </SidebarProvider>
    );
  };

  return (
    <>
      {renderContent()}
      <Toaster />
    </>
  );
}

function App() {
  // Register service worker for caching and offline support
  useEffect(() => {
    if ('serviceWorker' in navigator && import.meta.env.PROD) {
      navigator.serviceWorker
        .register('/sw.js')
        .then((registration) => {
          logger.info(
            'Service Worker registered successfully:',
            registration.scope
          );

          // Handle service worker updates
          registration.addEventListener('updatefound', () => {
            const newWorker = registration.installing;
            if (newWorker) {
              newWorker.addEventListener('statechange', () => {
                if (
                  newWorker.state === 'installed' &&
                  navigator.serviceWorker.controller
                ) {
                  // New service worker available, notify user
                  logger.info(
                    'New service worker available, consider refreshing the page'
                  );
                }
              });
            }
          });
        })
        .catch((error) => {
          logger.error('Service Worker registration failed:', error);
        });
    }
  }, []);

  return (
    <ErrorBoundary>
      <ErrorProvider>
        <QueryClientProvider client={queryClient}>
          <AuthProvider>
            <TooltipProvider>
              <AppContent />
            </TooltipProvider>
          </AuthProvider>
        </QueryClientProvider>
      </ErrorProvider>
    </ErrorBoundary>
  );
}

export default App;

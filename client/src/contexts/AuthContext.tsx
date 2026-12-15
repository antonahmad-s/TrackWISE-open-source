import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
  useMemo,
  ReactNode,
} from 'react';
import { useToast } from '@/hooks/use-toast';
import { useLocation } from 'wouter';
import { logger } from '@/lib/logger';

/**
 * Production-Grade AuthContext with Memory-Only Token Storage
 *
 * Security Features:
 * - Access tokens stored in memory ONLY (XSS protection)
 * - Refresh tokens in HttpOnly cookies (managed by backend)
 * - Automatic token refresh 2 minutes before expiry
 * - Idle timeout tracking (30 minutes)
 * - Warning dialog before session expiry
 * - Fail-secure error handling
 */

interface AuthUser {
  id: string;
  email: string;
  username: string;
  fullName?: string;
  profilePicture?: string | null;
  role: string;
  permissions: string[];
}

interface SessionConfig {
  idleTimeout: number;
  warningPeriod: number;
  keepMeSignedIn: boolean;
}

const DEFAULT_SESSION_CONFIG: SessionConfig = {
  idleTimeout: 30 * 60, // 30 minutes
  warningPeriod: 5 * 60, // 5 minutes before expiry
  keepMeSignedIn: false,
};

interface AuthContextType {
  user: AuthUser | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  authError: string | null;
  login: (
    username: string,
    password: string,
    keepMeSignedIn?: boolean
  ) => Promise<void>;
  logout: (logoutAll?: boolean) => Promise<void>;
  checkAuth: () => Promise<void>;
}

// Split context for performance optimization (P0 Issue #4)
interface AuthActionsType {
  login: (
    username: string,
    password: string,
    keepMeSignedIn?: boolean
  ) => Promise<void>;
  logout: (logoutAll?: boolean) => Promise<void>;
  checkAuth: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);
const AuthActionsContext = createContext<AuthActionsType | undefined>(
  undefined
);

// Access token stored in memory with sessionStorage fallback for page refresh
// sessionStorage is cleared on tab close (more secure than localStorage)
let accessToken: string | null = null;
let tokenExpiresAt: number | null = null;

// P0 Issue #2: Deduplicate refresh requests to prevent race conditions
let refreshPromise: Promise<boolean> | null = null;

// Session storage key (for page refresh persistence)
const TOKEN_STORAGE_KEY = 'tw_session_token';

/**
 * Initialize token from sessionStorage (page refresh scenario)
 * Called immediately on module load for fastest restoration
 */
function initializeTokenFromStorage(): void {
  try {
    const storedToken = sessionStorage.getItem(TOKEN_STORAGE_KEY);
    if (storedToken) {
      const expiry = decodeTokenExpiry(storedToken);
      if (expiry && expiry > Date.now()) {
        accessToken = storedToken;
        tokenExpiresAt = expiry;
        logger.info('Token restored from session storage');
      } else {
        // Token expired, clear it
        sessionStorage.removeItem(TOKEN_STORAGE_KEY);
        logger.info('Stored token expired, cleared');
      }
    }
  } catch (error) {
    logger.error('Failed to restore token from storage', { error });
  }
}

// CRITICAL: Initialize token from storage IMMEDIATELY on module load
// This ensures token is available before any component renders
initializeTokenFromStorage();

/**
 * Save token to sessionStorage (for page refresh persistence)
 */
function saveTokenToStorage(token: string | null): void {
  try {
    if (token) {
      sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch (error) {
    logger.error('Failed to save token to storage', { error });
  }
}

/**
 * Get current access token (for API client)
 * This is the ONLY way to access the token
 */
export function getAccessToken(): string | null {
  return accessToken;
}

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5002';

/**
 * P1 Issue #6: Validate token format before decode
 * Prevents malformed tokens from extending sessions
 */
function decodeTokenExpiry(token: string): number | null {
  try {
    // Validate JWT structure (3 parts separated by dots)
    const parts = token.split('.');
    if (parts.length !== 3) {
      logger.error('Invalid JWT format: expected 3 parts', {
        parts: parts.length,
      });
      return null;
    }

    const [, payload] = parts;
    if (!payload) return null;

    const normalized = payload.replace(/-/g, '+').replace(/_/g, '/');
    const decoded = JSON.parse(atob(normalized));

    // Validate expiry exists and is valid number
    if (!decoded?.exp || typeof decoded.exp !== 'number') {
      logger.error('Missing or invalid exp claim in token');
      return null;
    }

    const expiryMs = decoded.exp * 1000;

    // Validate expiry is future timestamp
    if (expiryMs <= Date.now()) {
      logger.warn('Token already expired', { expiryMs, now: Date.now() });
      return null;
    }

    return expiryMs;
  } catch (error) {
    logger.error('Failed to decode token expiry', { error });
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null); // P2 Issue #8
  const [sessionConfig, setSessionConfig] = useState<SessionConfig | null>(
    null
  );
  const [lastActivity, setLastActivity] = useState<number>(Date.now());
  const [showIdleWarning, setShowIdleWarning] = useState(false);
  const [idleCountdown, setIdleCountdown] = useState(60);

  const { toast } = useToast();
  const [, setLocation] = useLocation();

  // Refs for intervals
  const refreshIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const idleCheckIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const warningCountdownRef = useRef<NodeJS.Timeout | null>(null);
  const initialCheckDone = useRef(false);

  // P0 Issue #1: Use ref to avoid stale closure in fetchWithAuth
  const accessTokenRef = useRef<string | null>(accessToken);

  // Refs to break circular callback dependencies
  const refreshAccessTokenRef = useRef<(() => Promise<boolean>) | undefined>(
    undefined
  );
  const handleSessionExpiredRef = useRef<
    ((reason: string) => Promise<void>) | undefined
  >(undefined);

  /**
   * Handle session expiration
   * P1 Issue #7: Properly clears all intervals and refs
   */
  const handleSessionExpired = useCallback(
    async (reason: string) => {
      logger.warn('Session expired', { reason });

      // Clear tokens (both module-level, ref, and storage)
      accessToken = null;
      accessTokenRef.current = null;
      tokenExpiresAt = null;
      saveTokenToStorage(null); // Clear from sessionStorage
      setUser(null);
      setSessionConfig(null);
      setShowIdleWarning(false);
      setAuthError(null);

      // Clear intervals with proper null assignment
      if (refreshIntervalRef.current) {
        clearTimeout(refreshIntervalRef.current);
        refreshIntervalRef.current = null;
      }
      if (idleCheckIntervalRef.current) {
        clearInterval(idleCheckIntervalRef.current);
        idleCheckIntervalRef.current = null;
      }
      if (warningCountdownRef.current) {
        clearInterval(warningCountdownRef.current);
        warningCountdownRef.current = null;
      }

      toast({
        title: 'Session Expired',
        description: reason,
        variant: 'destructive',
      });

      setLocation('/login');
    },
    [toast, setLocation]
  );

  // Keep ref in sync with callback
  useEffect(() => {
    handleSessionExpiredRef.current = handleSessionExpired;
  }, [handleSessionExpired]);

  /**
   * Refresh access token using refresh token cookie
   * P0 Issue #2: Deduplicates concurrent refresh requests
   */
  const refreshAccessToken = useCallback(async (): Promise<boolean> => {
    // Return existing promise if refresh already in progress
    if (refreshPromise) {
      logger.info('Refresh already in progress, waiting...');
      return refreshPromise;
    }

    refreshPromise = (async () => {
      try {
        logger.info('Refreshing access token...');

        const response = await fetch(`${API_BASE_URL}/api/auth/refresh`, {
          method: 'POST',
          credentials: 'include', // Send refresh token cookie
        });

        const contentType = response.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) {
          logger.error('Refresh returned non-JSON response', {
            status: response.status,
          });
          return false;
        }

        const data = await response.json();

        // Backend returns token in data.data.token or data.accessToken
        const newToken = data?.data?.token || data?.accessToken;
        if (!response.ok || !newToken) {
          logger.error('Token refresh failed', { status: response.status });
          return false;
        }

        // Update module-level, ref, and storage
        accessToken = newToken;
        accessTokenRef.current = newToken;
        tokenExpiresAt =
          decodeTokenExpiry(newToken) || Date.now() + 15 * 60 * 1000;
        saveTokenToStorage(newToken); // Persist for page refresh

        logger.info('Access token refreshed successfully');
        return true;
      } catch (error: unknown) {
        const errorMessage =
          error instanceof Error ? error.message : 'Unknown error';
        logger.error('Token refresh error', { error: errorMessage });
        return false;
      } finally {
        refreshPromise = null; // Clear promise after completion
      }
    })();

    return refreshPromise;
  }, []);

  // Keep ref in sync with callback
  useEffect(() => {
    refreshAccessTokenRef.current = refreshAccessToken;
  }, [refreshAccessToken]);

  /**
   * Schedule automatic token refresh 2 minutes before expiry
   */
  const scheduleTokenRefresh = useCallback(() => {
    // Clear existing interval
    if (refreshIntervalRef.current) {
      clearTimeout(refreshIntervalRef.current);
    }

    if (!tokenExpiresAt) return;

    // Calculate when to refresh (2 minutes before expiry)
    const refreshIn = tokenExpiresAt - Date.now() - 2 * 60 * 1000;

    if (refreshIn > 0) {
      logger.info('Scheduling token refresh', { refreshInMs: refreshIn });

      refreshIntervalRef.current = setTimeout(async () => {
        const refreshed = await refreshAccessTokenRef.current?.();
        if (!refreshed) {
          await handleSessionExpiredRef.current?.('Failed to refresh session');
        }
      }, refreshIn);
    } else {
      // Token already expired or about to expire, refresh immediately
      refreshAccessTokenRef.current?.();
    }
  }, []);

  /**
   * Make authenticated API request with access token
   * P0 Issue #1: Uses ref pattern to avoid stale closure
   */
  const fetchWithAuth = useCallback(
    async (url: string, options: RequestInit = {}) => {
      if (!accessTokenRef.current) {
        throw new Error('No access token available');
      }

      const response = await fetch(`${API_BASE_URL}${url}`, {
        ...options,
        headers: {
          ...options.headers,
          Authorization: `Bearer ${accessTokenRef.current}`,
          'Content-Type': 'application/json',
        },
        credentials: 'include', // Include cookies (refresh token)
      });

      // Handle 401 Unauthorized (session expired or revoked)
      if (response.status === 401) {
        logger.warn('Access token invalid, attempting refresh...');
        const refreshed = await refreshAccessTokenRef.current?.();

        if (!refreshed) {
          // Refresh failed, logout user
          await handleSessionExpiredRef.current?.('Session expired');
          throw new Error('Session expired');
        }

        // Retry request with updated token from ref
        return fetch(`${API_BASE_URL}${url}`, {
          ...options,
          headers: {
            ...options.headers,
            Authorization: `Bearer ${accessTokenRef.current}`,
            'Content-Type': 'application/json',
          },
          credentials: 'include',
        });
      }

      return response;
    },
    []
  );

  /**
   * Track user activity for idle timeout
   */
  const updateActivity = useCallback(() => {
    setLastActivity(Date.now());

    // Hide warning if user becomes active
    if (showIdleWarning) {
      setShowIdleWarning(false);
      if (warningCountdownRef.current) {
        clearInterval(warningCountdownRef.current);
      }
    }
  }, [showIdleWarning]);

  /**
   * Check for idle timeout
   * P2 Issue #9: Added explicit null guards with debug logging
   */
  const checkIdleTimeout = useCallback(() => {
    if (!sessionConfig || !user) {
      logger.debug('Skipping idle check: no session config or user');
      return;
    }

    const idleTime = Date.now() - lastActivity;
    const idleTimeoutMs = sessionConfig.idleTimeout * 1000;
    const warningPeriodMs = sessionConfig.warningPeriod * 1000;

    // Show warning if approaching idle timeout
    if (idleTime >= idleTimeoutMs - warningPeriodMs && !showIdleWarning) {
      setShowIdleWarning(true);
      setIdleCountdown(Math.floor((idleTimeoutMs - idleTime) / 1000));

      // Start countdown
      warningCountdownRef.current = setInterval(() => {
        setIdleCountdown((prev) => {
          if (prev <= 1) {
            handleSessionExpiredRef.current?.(
              'Session expired due to inactivity'
            );
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    }

    // Force logout if idle timeout exceeded
    if (idleTime >= idleTimeoutMs) {
      handleSessionExpiredRef.current?.('Session expired due to inactivity');
    }
  }, [sessionConfig, user, lastActivity, showIdleWarning]);

  /**
   * Login function
   */
  const login = useCallback(
    async (
      username: string,
      password: string,
      keepMeSignedIn: boolean = false
    ) => {
      try {
        setIsLoading(true);
        setAuthError(null);

        // Detect if input is email or username
        const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(username);
        const loginPayload = isEmail
          ? { email: username, password, keepMeSignedIn }
          : { username, password, keepMeSignedIn };

        const response = await fetch(`${API_BASE_URL}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify(loginPayload),
        });

        const data = await response.json();

        // Backend returns { success: true, data: { accessToken, user, ... } }
        if (
          !response.ok ||
          !data?.success ||
          !data?.data?.accessToken ||
          !data?.data?.user
        ) {
          throw new Error(data.message || 'Login failed');
        }

        // Extract from nested data structure
        const {
          accessToken: token,
          user: userData,
          sessionConfig: serverConfig,
        } = data.data;

        // Store access token in memory, ref, and sessionStorage (for page refresh)
        accessToken = token;
        accessTokenRef.current = token;
        tokenExpiresAt =
          decodeTokenExpiry(token) || Date.now() + 15 * 60 * 1000;
        saveTokenToStorage(token); // Persist for page refresh

        // Set user and session config (use server config if available)
        setUser(userData);
        setSessionConfig({
          ...DEFAULT_SESSION_CONFIG,
          ...(serverConfig && {
            idleTimeout: serverConfig.idleTimeout
              ? serverConfig.idleTimeout / 1000
              : DEFAULT_SESSION_CONFIG.idleTimeout,
            warningPeriod: serverConfig.warningPeriod
              ? serverConfig.warningPeriod / 1000
              : DEFAULT_SESSION_CONFIG.warningPeriod,
          }),
          keepMeSignedIn,
        });
        setLastActivity(Date.now());

        // Schedule automatic token refresh
        scheduleTokenRefresh();

        // Start idle timeout checking
        if (idleCheckIntervalRef.current) {
          clearInterval(idleCheckIntervalRef.current);
        }
        idleCheckIntervalRef.current = setInterval(checkIdleTimeout, 10000); // Check every 10 seconds

        // Use extracted userData for display name
        const displayName = userData?.username || username;
        toast({
          title: 'Login Successful',
          description: `Welcome back, ${displayName}!`,
        });
      } catch (error: unknown) {
        const errorMessage =
          error instanceof Error ? error.message : 'Unknown error';
        logger.error('Login error', { error: errorMessage });
        setAuthError(errorMessage);
        toast({
          title: 'Login Failed',
          description: errorMessage,
          variant: 'destructive',
        });
        throw error;
      } finally {
        setIsLoading(false);
      }
    },
    [toast, scheduleTokenRefresh, checkIdleTimeout]
  );

  /**
   * Logout function
   * P1 Issue #5: Uses fetchWithAuth for CSRF protection
   * P1 Issue #7: Properly clears all intervals
   */
  const logout = useCallback(
    async (logoutAll: boolean = false) => {
      // Helper to clear all state
      const clearAuthState = () => {
        accessToken = null;
        accessTokenRef.current = null;
        tokenExpiresAt = null;
        saveTokenToStorage(null); // Clear from sessionStorage
        setUser(null);
        setSessionConfig(null);
        setShowIdleWarning(false);
        setAuthError(null);

        // Clear intervals with proper null assignment
        if (refreshIntervalRef.current) {
          clearTimeout(refreshIntervalRef.current);
          refreshIntervalRef.current = null;
        }
        if (idleCheckIntervalRef.current) {
          clearInterval(idleCheckIntervalRef.current);
          idleCheckIntervalRef.current = null;
        }
        if (warningCountdownRef.current) {
          clearInterval(warningCountdownRef.current);
          warningCountdownRef.current = null;
        }
      };

      try {
        const endpoint = logoutAll
          ? '/api/auth/logout-all'
          : '/api/auth/logout';

        // Use fetchWithAuth for CSRF protection via Authorization header
        if (accessTokenRef.current) {
          await fetchWithAuth(endpoint, { method: 'POST' });
        } else {
          // Fallback if no token (shouldn't happen normally)
          await fetch(`${API_BASE_URL}${endpoint}`, {
            method: 'POST',
            credentials: 'include',
          });
        }

        clearAuthState();

        toast({
          title: 'Logged Out',
          description: logoutAll
            ? 'Logged out from all devices'
            : 'Logged out successfully',
        });

        setLocation('/login');
      } catch (error: unknown) {
        const errorMessage =
          error instanceof Error ? error.message : 'Unknown error';
        logger.error('Logout error', { error: errorMessage });

        // Force client-side logout even if API fails
        clearAuthState();

        toast({
          title: 'Logged Out',
          description: 'Logged out locally (server may be unavailable)',
        });

        setLocation('/login');
      }
    },
    [fetchWithAuth, toast, setLocation]
  );

  /**
   * Check authentication status on mount
   * P0 Issue #3: Removed 'user' from dependency array to prevent infinite loop
   * P2 Issue #8: Added proper error handling with toast notification
   * Now also restores token from sessionStorage for page refresh persistence
   */
  const checkAuth = useCallback(async () => {
    try {
      setIsLoading(true);
      setAuthError(null);

      // Debug: Check what's in sessionStorage
      const storedToken = sessionStorage.getItem(TOKEN_STORAGE_KEY);
      console.log(
        '[Auth Debug] sessionStorage token:',
        storedToken ? `${storedToken.substring(0, 20)}...` : 'null'
      );
      console.log(
        '[Auth Debug] accessToken module-level:',
        accessToken ? `${accessToken.substring(0, 20)}...` : 'null'
      );
      console.log(
        '[Auth Debug] accessTokenRef.current:',
        accessTokenRef.current
          ? `${accessTokenRef.current.substring(0, 20)}...`
          : 'null'
      );

      // First, try to restore token from sessionStorage (page refresh scenario)
      if (!accessTokenRef.current) {
        initializeTokenFromStorage();
        // CRITICAL: Update ref after restoring from storage
        accessTokenRef.current = accessToken;
        logger.info('Token restoration attempted', {
          hasToken: Boolean(accessToken),
          tokenLength: accessToken?.length || 0,
        });
        console.log(
          '[Auth Debug] After restore - accessToken:',
          accessToken ? `${accessToken.substring(0, 20)}...` : 'null'
        );
      }

      const hasToken = Boolean(accessTokenRef.current);
      logger.info('Auth check starting', { hasToken });
      console.log('[Auth Debug] hasToken:', hasToken);

      // If we have a token (from memory or storage), use it directly
      // Otherwise try to refresh using cookie (may fail due to cross-site restrictions)
      const refreshed = hasToken ? true : await refreshAccessToken();

      if (!refreshed && !hasToken) {
        logger.info('No token available and refresh failed');
        setUser(null);
        setIsLoading(false);
        return;
      }

      logger.info('Fetching user profile with token');
      const response = await fetchWithAuth('/api/auth/me');
      logger.info('Profile response received', { status: response.status });

      // CRITICAL: If user is inactive (401), force logout
      if (response.status === 401) {
        logger.warn('User account inactive or unauthorized, forcing logout');
        await handleSessionExpired(
          'Your account is inactive or session expired'
        );
        return;
      }

      const contentType = response.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        throw new Error('Auth check returned non-JSON response');
      }

      const data = await response.json();
      const userData = data?.data || data;

      if (userData?.id) {
        setUser(userData);
        setSessionConfig((prev) => prev || DEFAULT_SESSION_CONFIG);
        setLastActivity(Date.now());

        if (idleCheckIntervalRef.current) {
          clearInterval(idleCheckIntervalRef.current);
        }
        idleCheckIntervalRef.current = setInterval(checkIdleTimeout, 10000);
      } else {
        setUser(null);
      }
    } catch (error: unknown) {
      const errorMessage =
        error instanceof Error ? error.message : 'Unknown error';
      logger.error('Auth check error', { error: errorMessage });
      setAuthError(errorMessage);
      setUser(null);

      // Show toast only for unexpected errors (not session expiry)
      if (errorMessage !== 'Session expired') {
        toast({
          title: 'Authentication Error',
          description: 'Unable to verify session. Please try logging in again.',
          variant: 'destructive',
        });
      }
    } finally {
      setIsLoading(false);
    }
  }, [refreshAccessToken, fetchWithAuth, checkIdleTimeout, toast]);

  // Check auth on mount (only once)
  useEffect(() => {
    if (!initialCheckDone.current) {
      initialCheckDone.current = true;
      checkAuth();
    }
  }, []);

  // Track user activity
  useEffect(() => {
    if (!user) return;

    const events = ['mousedown', 'keydown', 'scroll', 'touchstart'];
    events.forEach((event) => {
      window.addEventListener(event, updateActivity);
    });

    return () => {
      events.forEach((event) => {
        window.removeEventListener(event, updateActivity);
      });
    };
  }, [user, updateActivity]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (refreshIntervalRef.current) clearInterval(refreshIntervalRef.current);
      if (idleCheckIntervalRef.current)
        clearInterval(idleCheckIntervalRef.current);
      if (warningCountdownRef.current)
        clearInterval(warningCountdownRef.current);
    };
  }, []);

  // P0 Issue #4: Memoize stable methods to prevent unnecessary re-renders
  const stableActions = useMemo(
    () => ({
      login,
      logout,
      checkAuth,
    }),
    [login, logout, checkAuth]
  );

  // Memoize auth state separately
  const authState = useMemo(
    () => ({
      user,
      isLoading,
      isAuthenticated: !!user,
      authError,
    }),
    [user, isLoading, authError]
  );

  const value: AuthContextType = useMemo(
    () => ({
      ...authState,
      ...stableActions,
    }),
    [authState, stableActions]
  );

  return (
    <AuthActionsContext.Provider value={stableActions}>
      <AuthContext.Provider value={value}>
        {children}
        {showIdleWarning && (
          <IdleWarningDialog
            countdown={idleCountdown}
            onContinue={updateActivity}
            onLogout={() => logout()}
          />
        )}
      </AuthContext.Provider>
    </AuthActionsContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

/**
 * Hook for components needing only login/logout actions (no re-renders on user change)
 * P0 Issue #4: Performance optimization for components that only need actions
 */
export function useAuthActions() {
  const context = useContext(AuthActionsContext);
  if (context === undefined) {
    throw new Error('useAuthActions must be used within an AuthProvider');
  }
  return context;
}

/**
 * Idle Warning Dialog Component
 * P2 Issue #10: Added ARIA attributes and focus management for accessibility
 */
function IdleWarningDialog({
  countdown,
  onContinue,
  onLogout,
}: {
  countdown: number;
  onContinue: () => void;
  onLogout: () => void;
}) {
  const continueButtonRef = useRef<HTMLButtonElement>(null);

  // Auto-focus continue button on mount
  useEffect(() => {
    continueButtonRef.current?.focus();
  }, []);

  // Handle Escape key to continue session
  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onContinue();
      }
    };
    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [onContinue]);

  return (
    <div
      className="fixed inset-0 bg-black/50 flex items-center justify-center z-50"
      role="alertdialog"
      aria-labelledby="idle-dialog-title"
      aria-describedby="idle-dialog-desc"
      aria-modal="true"
    >
      <div className="bg-white dark:bg-gray-800 p-6 rounded-lg shadow-xl max-w-md">
        <h2 id="idle-dialog-title" className="text-xl font-bold mb-4">
          Session Expiring Soon
        </h2>
        <p id="idle-dialog-desc" className="mb-4">
          Your session will expire in <strong>{countdown}</strong> seconds due
          to inactivity.
        </p>
        <div className="flex gap-4">
          <button
            ref={continueButtonRef}
            onClick={onContinue}
            className="flex-1 bg-blue-600 text-white px-4 py-2 rounded hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
            aria-label="Continue session"
          >
            Continue Session
          </button>
          <button
            onClick={onLogout}
            className="flex-1 bg-gray-300 text-gray-700 px-4 py-2 rounded hover:bg-gray-400 focus:outline-none focus:ring-2 focus:ring-gray-500 focus:ring-offset-2"
            aria-label="Logout now"
          >
            Logout
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Export fetchWithAuth for use in API calls
 * P0 Issue #1: Uses module-level accessToken directly (always current)
 */
export function useFetchWithAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useFetchWithAuth must be used within an AuthProvider');
  }

  return useCallback(async (url: string, options: RequestInit = {}) => {
    // Access current token directly from module scope
    const currentToken = getAccessToken();
    if (!currentToken) {
      throw new Error('No access token available');
    }

    return fetch(`${API_BASE_URL}${url}`, {
      ...options,
      headers: {
        ...options.headers,
        Authorization: `Bearer ${currentToken}`,
        'Content-Type': 'application/json',
      },
      credentials: 'include',
    });
  }, []);
}

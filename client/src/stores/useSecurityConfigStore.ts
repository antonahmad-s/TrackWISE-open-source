import { create } from 'zustand';
import { devtools } from 'zustand/middleware';
import type { SecurityConfig } from '@/schemas/securityConfigSchema';

interface SecurityConfigState {
  config: SecurityConfig | null;
  originalConfig: SecurityConfig | null; // For rollback
  hasChanges: boolean;

  // Actions
  setConfig: (config: SecurityConfig) => void;
  updateField: <K extends keyof SecurityConfig>(
    key: K,
    value: SecurityConfig[K]
  ) => void;
  reset: () => void;
  rollback: () => void;
}

export const useSecurityConfigStore = create<SecurityConfigState>()(
  devtools(
    (set, get) => ({
      config: null,
      originalConfig: null,
      hasChanges: false,

      setConfig: (config) =>
        set({
          config,
          originalConfig: config,
          hasChanges: false,
        }),

      updateField: (key, value) => {
        const { config } = get();
        if (!config) return;

        set({
          config: { ...config, [key]: value },
          hasChanges: true,
        });
      },

      reset: () => {
        const { originalConfig } = get();
        set({
          config: originalConfig,
          hasChanges: false,
        });
      },

      rollback: () => {
        const { originalConfig } = get();
        set({
          config: originalConfig,
          hasChanges: false,
        });
      },
    }),
    { name: 'SecurityConfigStore' }
  )
);

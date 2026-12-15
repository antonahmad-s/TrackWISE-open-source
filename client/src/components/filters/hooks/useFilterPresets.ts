import { useState, useCallback, useEffect } from 'react';
import type { AdvancedFilterState } from './useFilterState';

interface FilterPreset {
  id: string;
  name: string;
  filters: Partial<AdvancedFilterState>;
}

const STORAGE_KEY = 'bugFilterPresets';

/**
 * Hook for managing filter presets (save/load/delete)
 */
export function useFilterPresets(
  filters: AdvancedFilterState,
  onFilterChange: (_filters: AdvancedFilterState) => void
) {
  const [presets, setPresets] = useState<FilterPreset[]>([]);
  const [showPresets, setShowPresets] = useState(false);

  // Load presets from localStorage on mount
  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          setPresets(parsed);
        }
      }
    } catch (error) {
      console.error('Failed to load filter presets:', error);
    }
  }, []);

  // Save presets to localStorage
  const savePresetsToStorage = useCallback((newPresets: FilterPreset[]) => {
    try {
      setPresets(newPresets);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(newPresets));
    } catch (error) {
      console.error('Failed to save filter presets:', error);
    }
  }, []);

  const saveCurrentAsPreset = useCallback(() => {
    const presetName = prompt('Enter a name for this filter preset:');
    if (!presetName || !presetName.trim()) return;

    const newPreset: FilterPreset = {
      id: Date.now().toString(),
      name: presetName.trim(),
      filters: { ...filters },
    };

    savePresetsToStorage([...presets, newPreset]);
  }, [filters, presets, savePresetsToStorage]);

  const loadPreset = useCallback(
    (preset: FilterPreset) => {
      onFilterChange({
        search: '',
        status: [],
        priority: [],
        severity: [],
        environment: [],
        service: [],
        serviceType: [],
        assigneeId: [],
        reporterId: [],
        projectName: [],
        tags: [],
        dateFrom: undefined,
        dateTo: undefined,
        myBugsOnly: false,
        ...preset.filters,
      } as AdvancedFilterState);
      setShowPresets(false);
    },
    [onFilterChange]
  );

  const deletePreset = useCallback(
    (id: string) => {
      savePresetsToStorage(presets.filter((p) => p.id !== id));
    },
    [presets, savePresetsToStorage]
  );

  return {
    presets,
    showPresets,
    setShowPresets,
    saveCurrentAsPreset,
    loadPreset,
    deletePreset,
  };
}

export type { FilterPreset };

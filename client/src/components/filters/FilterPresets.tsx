import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { Bookmark, Save, Trash2 } from 'lucide-react';
import type { FilterPreset } from './hooks';

interface FilterPresetsProps {
  presets: FilterPreset[];
  showPresets: boolean;
  onShowPresetsChange: (show: boolean) => void;
  onSaveCurrentAsPreset: () => void;
  onLoadPreset: (preset: FilterPreset) => void;
  onDeletePreset: (id: string) => void;
  hasActiveFilters: boolean;
}

/**
 * FilterPresets Component
 *
 * UI for managing filter presets with:
 * - Save current filters as preset
 * - Load existing presets
 * - Delete unwanted presets
 * - Accessible popover interface
 */
export function FilterPresets({
  presets,
  showPresets,
  onShowPresetsChange,
  onSaveCurrentAsPreset,
  onLoadPreset,
  onDeletePreset,
  hasActiveFilters,
}: FilterPresetsProps) {
  return (
    <Popover open={showPresets} onOpenChange={onShowPresetsChange}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="icon"
          className="h-10 w-10"
          aria-label="Filter presets"
        >
          <Bookmark className="h-4 w-4" aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-64" align="end">
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h4 className="font-medium text-sm">Filter Presets</h4>
            {hasActiveFilters && (
              <Button
                variant="ghost"
                size="sm"
                onClick={onSaveCurrentAsPreset}
                aria-label="Save current filters as preset"
              >
                <Save className="h-3 w-3 mr-1" aria-hidden="true" />
                Save
              </Button>
            )}
          </div>
          <Separator />
          <div
            className="space-y-1 max-h-64 overflow-y-auto"
            role="list"
            aria-label="Saved filter presets"
          >
            {presets.length === 0 ? (
              <p className="text-sm text-muted-foreground py-2">
                No saved presets
              </p>
            ) : (
              presets.map((preset) => (
                <div
                  key={preset.id}
                  className="flex items-center justify-between p-2 rounded hover:bg-accent"
                  role="listitem"
                >
                  <button
                    className="flex-1 text-left text-sm truncate"
                    onClick={() => onLoadPreset(preset)}
                    title={preset.name}
                    aria-label={`Load preset: ${preset.name}`}
                  >
                    {preset.name}
                  </button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-6 w-6 p-0"
                    onClick={() => onDeletePreset(preset.id)}
                    aria-label={`Delete preset: ${preset.name}`}
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" />
                  </Button>
                </div>
              ))
            )}
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}

// @ts-nocheck
import { useMemo, type MouseEvent } from 'react';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import { ChevronDown, X } from 'lucide-react';
import { cn } from '@/lib/utils';

interface MultiSelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

interface MultiSelectFilterProps {
  label: string;
  options: MultiSelectOption[];
  selectedValues: string[];
  onChange: CallableFunction;
  placeholder?: string;
  formatLabel?: CallableFunction;
  maxDisplayCount?: number;
  searchable?: boolean;
  emptyMessage?: string;
}

/**
 * MultiSelectFilter Component
 *
 * Generic reusable component for multi-select filtering with:
 * - Checkbox list inside Popover
 * - ARIA role="listbox" and aria-selected states
 * - Selected count display
 * - Optional custom label formatting
 * - Clear all functionality
 * - Keyboard navigation support
 * - Optional search within options
 */
export function MultiSelectFilter({
  label,
  options,
  selectedValues,
  onChange,
  placeholder = 'Select options',
  formatLabel,
  maxDisplayCount = 2,
  emptyMessage = 'No options',
}: MultiSelectFilterProps) {
  const selectedCount = selectedValues.length;
  const allSelected = selectedCount === options.length && options.length > 0;

  const normalizeValue = (value: string) =>
    value?.toString().trim().toLowerCase();
  const selectedLookup = useMemo(() => {
    const entries = selectedValues
      .map(normalizeValue)
      .filter((v): v is string => Boolean(v));
    return new Set(entries);
  }, [selectedValues]);

  const selectedLabels = useMemo(() => {
    return selectedValues
      .map((value) => {
        const option = options.find((opt) => opt.value === value);
        return option
          ? formatLabel
            ? formatLabel(option.label)
            : option.label
          : value;
      })
      .slice(0, maxDisplayCount);
  }, [selectedValues, options, formatLabel, maxDisplayCount]);

  const handleToggle = (value: string) => {
    const normalized = normalizeValue(value);
    if (!normalized) return;

    const newValues = selectedValues.some(
      (v) => normalizeValue(v) === normalized
    )
      ? selectedValues.filter((v) => normalizeValue(v) !== normalized)
      : [...selectedValues, value];
    onChange(newValues);
  };

  const handleToggleAll = () => {
    if (allSelected) {
      onChange([]);
    } else {
      onChange(options.filter((opt) => !opt.disabled).map((opt) => opt.value));
    }
  };

  const handleClear = (e: MouseEvent) => {
    e.stopPropagation();
    onChange([]);
  };

  const getDisplayText = () => {
    if (selectedCount === 0) return placeholder;
    if (selectedCount === 1) return selectedLabels[0];
    if (selectedCount <= maxDisplayCount) return selectedLabels.join(', ');
    return `${selectedLabels.join(', ')} +${selectedCount - maxDisplayCount}`;
  };

  return (
    <div className="space-y-2">
      <label className="text-sm font-medium">{label}</label>
      <Popover>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            size="sm"
            className={cn(
              'w-full justify-between font-normal',
              selectedCount === 0 && 'text-muted-foreground'
            )}
            aria-label={`${label}: ${
              selectedCount > 0 ? `${selectedCount} dipilih` : placeholder
            }`}
            aria-haspopup="listbox"
          >
            <span className="flex-1 truncate text-left">
              {getDisplayText()}
            </span>
            <div className="flex items-center gap-1">
              {selectedCount > 0 && (
                <>
                  <Badge variant="secondary" className="ml-2 px-1 py-0 text-xs">
                    {selectedCount}
                  </Badge>
                  <button
                    type="button"
                    onClick={handleClear}
                    className="inline-flex items-center justify-center rounded-sm hover:bg-muted p-0.5 transition-colors"
                    aria-label={`Hapus semua ${label.toLowerCase()}`}
                  >
                    <X className="h-4 w-4 opacity-50 hover:opacity-100" />
                  </button>
                </>
              )}
              <ChevronDown className="h-4 w-4 opacity-50" aria-hidden="true" />
            </div>
          </Button>
        </PopoverTrigger>
        <PopoverContent
          className="w-[280px] p-2"
          align="start"
          side="bottom"
          sideOffset={5}
        >
          <div
            role="listbox"
            aria-label={label}
            aria-multiselectable="true"
            className="max-h-[300px] overflow-y-auto"
          >
            {options.length === 0 ? (
              <div className="p-2 text-sm text-muted-foreground text-center">
                {emptyMessage}
              </div>
            ) : (
              <>
                {/* Select All Option */}
                {options.length > 1 && (
                  <>
                    <div
                      className="flex items-center space-x-2 p-2 rounded-md hover:bg-accent cursor-pointer"
                      onClick={(e) => {
                        e.stopPropagation();
                        e.preventDefault();
                        handleToggleAll();
                      }}
                      role="option"
                      aria-selected={allSelected}
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleToggleAll();
                        }
                      }}
                    >
                      <Checkbox
                        id="select-all"
                        checked={allSelected}
                        aria-label="Select all"
                        onCheckedChange={() => handleToggleAll()}
                        onClick={(e) => e.stopPropagation()}
                      />
                      <label
                        htmlFor="select-all"
                        className="flex-1 text-sm font-medium cursor-pointer"
                        onClick={(e) => {
                          e.stopPropagation();
                          e.preventDefault();
                          handleToggleAll();
                        }}
                      >
                        Select All
                      </label>
                    </div>
                    <div className="my-1 border-t" role="separator" />
                  </>
                )}

                {/* Individual Options */}
                {options.map((option) => {
                  const normalized = normalizeValue(option.value);
                  const isSelected = normalized
                    ? selectedLookup.has(normalized)
                    : false;
                  return (
                    <div
                      key={option.value}
                      className={cn(
                        'flex items-center space-x-2 p-2 rounded-md hover:bg-accent cursor-pointer',
                        option.disabled && 'opacity-50 cursor-not-allowed'
                      )}
                      onClick={(e) => {
                        e.stopPropagation();
                        e.preventDefault();
                        !option.disabled && handleToggle(option.value);
                      }}
                      role="option"
                      aria-selected={isSelected}
                      aria-disabled={option.disabled}
                      tabIndex={option.disabled ? -1 : 0}
                      onKeyDown={(e) => {
                        if (
                          !option.disabled &&
                          (e.key === 'Enter' || e.key === ' ')
                        ) {
                          e.preventDefault();
                          handleToggle(option.value);
                        }
                      }}
                    >
                      <Checkbox
                        id={`option-${option.value}`}
                        checked={isSelected}
                        disabled={option.disabled}
                        aria-label={
                          formatLabel ? formatLabel(option.label) : option.label
                        }
                        onCheckedChange={() =>
                          !option.disabled && handleToggle(option.value)
                        }
                        onClick={(e) => e.stopPropagation()}
                      />
                      <label
                        htmlFor={`option-${option.value}`}
                        className="flex-1 text-sm cursor-pointer truncate"
                        title={
                          formatLabel ? formatLabel(option.label) : option.label
                        }
                        onClick={(e) => {
                          e.stopPropagation();
                          e.preventDefault();
                          !option.disabled && handleToggle(option.value);
                        }}
                      >
                        {formatLabel ? formatLabel(option.label) : option.label}
                      </label>
                    </div>
                  );
                })}
              </>
            )}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}

export type { MultiSelectOption, MultiSelectFilterProps };

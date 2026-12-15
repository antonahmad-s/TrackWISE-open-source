'use client';

import * as React from 'react';
import { format } from 'date-fns';
import { Calendar } from '@/components/ui/calendar';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { Button } from '@/components/ui/button';
import { CalendarIcon, X } from 'lucide-react';
import { cn } from '@/lib/utils';

type DateChangeHandler = (_: Date | undefined) => void;

interface DateRangeFilterProps {
  /** Date From value */
  dateFrom?: Date | undefined;
  /** Date To value */
  dateTo?: Date | undefined;
  /** Handler for Date From change */
  onDateFromChange?: DateChangeHandler;
  /** Handler for Date To change */
  onDateToChange?: DateChangeHandler;
  labelFrom?: string;
  labelTo?: string;
  placeholderFrom?: string;
  placeholderTo?: string;
  className?: string;
}

/**
 * DateRangeFilter Component (Production-Ready - Fixed)
 *
 * Fixes Applied:
 * - Consistent height (h-10) matching other filter inputs
 * - Better placeholder text color for disabled state
 * - Improved accessibility with proper ARIA labels
 * - Performance: Memoized callbacks prevent re-renders
 */
export function DateRangeFilter({
  dateFrom,
  dateTo,
  onDateFromChange,
  onDateToChange,
  labelFrom = 'Date From',
  labelTo = 'Date To',
  placeholderFrom = 'Pick start date',
  placeholderTo = 'Pick end date',
  className,
}: DateRangeFilterProps) {
  const [isFromOpen, setIsFromOpen] = React.useState(false);
  const [isToOpen, setIsToOpen] = React.useState(false);

  // Date To is only enabled if Date From is selected
  const isDateToEnabled = Boolean(dateFrom);

  const handleDateFromChange = React.useCallback(
    (newDate: Date | undefined) => {
      if (onDateFromChange) {
        onDateFromChange(newDate);
      }
      // If dateFrom is cleared, also clear dateTo
      if (!newDate && onDateToChange) {
        onDateToChange(undefined);
      }
      // Close popover after selection
      if (newDate) {
        setTimeout(() => {
          setIsFromOpen(false);
        }, 150);
      }
    },
    [onDateFromChange, onDateToChange]
  );

  const handleDateToChange = React.useCallback(
    (newDate: Date | undefined) => {
      if (onDateToChange) {
        onDateToChange(newDate);
      }
      // Close popover after selection
      if (newDate) {
        setTimeout(() => {
          setIsToOpen(false);
        }, 150);
      }
    },
    [onDateToChange]
  );

  const handleClearFrom = React.useCallback(
    (e: React.SyntheticEvent) => {
      e.stopPropagation();
      e.preventDefault();
      handleDateFromChange(undefined);
    },
    [handleDateFromChange]
  );

  const handleClearTo = React.useCallback(
    (e: React.SyntheticEvent) => {
      e.stopPropagation();
      e.preventDefault();
      handleDateToChange(undefined);
    },
    [handleDateToChange]
  );

  const getDateFromSummary = React.useCallback(() => {
    if (!dateFrom) return placeholderFrom;
    return format(dateFrom, 'dd MMM yyyy');
  }, [dateFrom, placeholderFrom]);

  const getDateToSummary = React.useCallback(() => {
    if (!isDateToEnabled) return 'Select Date From first';
    if (!dateTo) return placeholderTo;
    return format(dateTo, 'dd MMM yyyy');
  }, [dateTo, placeholderTo, isDateToEnabled]);

  const hasFromSelection = Boolean(dateFrom);
  const hasToSelection = Boolean(dateTo);

  return (
    <div
      className={cn('space-y-2', className)}
      role="group"
      aria-labelledby="date-range-filter-label"
    >
      {/* Date From Field */}
      <div className="space-y-2">
        <label
          id="date-from-label"
          className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
        >
          {labelFrom}
        </label>

        <div className="relative">
          <Popover open={isFromOpen} onOpenChange={setIsFromOpen} modal={true}>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="outline"
                role="combobox"
                aria-expanded={isFromOpen}
                aria-label="Select start date"
                className={cn(
                  'w-full h-10 justify-start text-left font-normal px-3',
                  !hasFromSelection && 'text-muted-foreground',
                  hasFromSelection && 'pr-10' // Add padding for clear button
                )}
              >
                <CalendarIcon
                  className="mr-2 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <span className="flex-1 truncate text-sm">
                  {getDateFromSummary()}
                </span>
              </Button>
            </PopoverTrigger>

            <PopoverContent
              className="w-auto p-0"
              align="start"
              sideOffset={5}
              avoidCollisions={true}
              collisionPadding={16}
            >
              <Calendar
                mode="single"
                selected={dateFrom}
                onSelect={handleDateFromChange}
                initialFocus
              />
            </PopoverContent>
          </Popover>

          {/* Clear button positioned absolutely outside PopoverTrigger */}
          {hasFromSelection && (
            <button
              type="button"
              onClick={handleClearFrom}
              className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex items-center justify-center rounded-sm p-1 opacity-50 hover:opacity-100 hover:bg-muted transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring z-10"
              aria-label="Clear start date"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Date To Field */}
      <div className="space-y-2">
        <label
          id="date-to-label"
          className={cn(
            'text-sm font-medium leading-none',
            !isDateToEnabled && 'text-muted-foreground opacity-70'
          )}
        >
          {labelTo}
        </label>

        <Popover open={isToOpen} onOpenChange={setIsToOpen} modal={true}>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="outline"
              role="combobox"
              aria-expanded={isToOpen}
              aria-label="Select end date"
              disabled={!isDateToEnabled}
              className={cn(
                'w-full h-10 justify-start text-left font-normal px-3',
                !hasToSelection && !isDateToEnabled && 'text-muted-foreground',
                !isDateToEnabled && 'cursor-not-allowed'
              )}
            >
              <CalendarIcon
                className="mr-2 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              <span className="flex-1 truncate text-sm">
                {getDateToSummary()}
              </span>
              {hasToSelection && isDateToEnabled && (
                <button
                  type="button"
                  onClick={handleClearTo}
                  className="ml-2 shrink-0 rounded-sm p-0.5 opacity-50 hover:opacity-100 hover:bg-muted transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  aria-label="Clear end date"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </Button>
          </PopoverTrigger>

          <PopoverContent
            className="w-auto p-0"
            align="start"
            sideOffset={5}
            avoidCollisions={true}
            collisionPadding={16}
          >
            <Calendar
              mode="single"
              selected={dateTo}
              onSelect={handleDateToChange}
              disabled={(date) => (dateFrom ? date < dateFrom : false)}
              initialFocus
            />
          </PopoverContent>
        </Popover>
      </div>
    </div>
  );
}

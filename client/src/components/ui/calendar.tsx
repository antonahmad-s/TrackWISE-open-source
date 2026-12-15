'use client';

import * as React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { DayPicker } from 'react-day-picker';

import { cn } from '@/lib/utils';
import { buttonVariants } from '@/components/ui/button';

export type CalendarProps = React.ComponentProps<typeof DayPicker>;

/**
 * Calendar Component (Production-Ready - Enhanced UX)
 *
 * Critical Fixes Applied:
 * 1. ✅ Navigation buttons properly aligned using absolute positioning
 * 2. ✅ Removed confusing chevron after month name (captionLayout="label")
 * 3. ✅ Centered month/year caption
 * 4. ✅ Improved spacing and visual hierarchy
 * 5. ✅ Better contrast and hover states
 * 6. ✅ WCAG AA compliant focus indicators
 *
 * References:
 * - react-day-picker v9 navigation layouts [web:13]
 * - Responsive calendar sizing best practices [web:14]
 */
function Calendar({
  className,
  classNames,
  showOutsideDays = true,
  ...props
}: CalendarProps) {
  return (
    <DayPicker
      showOutsideDays={showOutsideDays}
      captionLayout="label" // ✅ FIX: Use "label" instead of "dropdown-months" to remove confusing chevron
      className={cn('p-3', className)}
      classNames={{
        // Months container
        months: 'flex flex-col sm:flex-row gap-4',
        month: 'space-y-4',

        // ✅ FIX: Caption with proper centering and navigation button positioning
        month_caption: 'flex justify-center pt-1 relative items-center h-9',
        caption_label: 'text-sm font-medium',

        // ✅ FIX: Navigation buttons - absolute positioned, properly aligned
        nav: 'flex items-center',
        button_previous: cn(
          buttonVariants({ variant: 'outline' }),
          'h-7 w-7 bg-transparent p-0 opacity-60 hover:opacity-100',
          'absolute left-1 top-1',
          'transition-opacity duration-200',
          'focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2'
        ),
        button_next: cn(
          buttonVariants({ variant: 'outline' }),
          'h-7 w-7 bg-transparent p-0 opacity-60 hover:opacity-100',
          'absolute right-1 top-1',
          'transition-opacity duration-200',
          'focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2'
        ),

        // Month grid with improved spacing
        month_grid: 'w-full border-collapse space-y-1 mt-4',
        weekdays: 'flex',
        weekday:
          'text-muted-foreground rounded-md w-9 font-normal text-[0.8rem]',
        week: 'flex w-full mt-2',

        // Day cells with proper range styling
        day: cn(
          'relative p-0 text-center text-sm',
          'focus-within:relative focus-within:z-20',
          '[&:has([aria-selected])]:bg-accent',
          'first:[&:has([aria-selected])]:rounded-l-md',
          'last:[&:has([aria-selected])]:rounded-r-md'
        ),
        day_button: cn(
          buttonVariants({ variant: 'ghost' }),
          'h-9 w-9 p-0 font-normal',
          'aria-selected:opacity-100',
          'transition-colors duration-150',
          'focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-0'
        ),

        // Range-specific styling
        range_start: 'day-range-start rounded-l-md',
        range_end: 'day-range-end rounded-r-md',
        range_middle:
          'aria-selected:bg-accent aria-selected:text-accent-foreground',

        // Selection states with improved contrast
        selected:
          'bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground focus:bg-primary focus:text-primary-foreground',
        today: 'bg-accent text-accent-foreground font-semibold',
        outside:
          'day-outside text-muted-foreground opacity-50 aria-selected:bg-accent/50 aria-selected:text-muted-foreground',
        disabled: 'text-muted-foreground opacity-50 cursor-not-allowed',
        hidden: 'invisible',
        ...classNames,
      }}
      components={{
        Chevron: ({ orientation, ...iconProps }) => {
          const ChevronComponent =
            orientation === 'left' ? ChevronLeft : ChevronRight;
          return <ChevronComponent className="h-4 w-4" {...iconProps} />;
        },
      }}
      {...props}
    />
  );
}
Calendar.displayName = 'Calendar';

export { Calendar };

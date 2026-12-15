'use client';

import * as React from 'react';
import { Calendar as CalendarIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
} from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import {
  Select,
  SelectTrigger,
  SelectContent,
  SelectValue,
  SelectItem,
} from '@/components/ui/select';
import { format } from 'date-fns';

interface ChronoSelectProps {
  value?: Date;
  onChange?: React.Dispatch<React.SetStateAction<Date | undefined>>;
  placeholder?: string;
  className?: string;
  yearRange?: [number, number]; // e.g. [2000, 2030]
}

export function ChronoSelect({
  value,
  onChange,
  placeholder = 'Pick a date',
  className,
  yearRange = [1970, 2050],
}: ChronoSelectProps) {
  const [open, setOpen] = React.useState(false);
  const [selected, setSelected] = React.useState<Date | undefined>(value);
  const [month, setMonth] = React.useState<Date>(selected ?? new Date());

  // Sync when parent updates value
  React.useEffect(() => {
    if (value) {
      setSelected(value);
      setMonth(value);
    }
  }, [value]);

  // years array
  const years = React.useMemo(() => {
    const [start, end] = yearRange;
    return Array.from({ length: end - start + 1 }, (_, i) => start + i);
  }, [yearRange]);

  const handleSelect = (date: Date | undefined) => {
    setSelected(date);
    setOpen(false);
    onChange?.(date);
  };

  const handleYearChange = (year: string) => {
    const newYear = parseInt(year, 10);
    const newDate = new Date(month);
    newDate.setFullYear(newYear);
    setMonth(newDate);
  };

  const handleMonthChange = (newMonth: Date) => {
    setMonth(newMonth);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-label="Select date"
          className={cn(
            'w-full justify-start text-left font-normal h-10',
            !selected && 'text-muted-foreground',
            className
          )}
        >
          <CalendarIcon className="mr-2 h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="truncate">
            {selected ? format(selected, 'PPP') : placeholder}
          </span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto p-0" sideOffset={4}>
        <div className="flex items-center justify-between gap-2 px-3 py-2 border-b bg-muted/30">
          <span className="text-sm font-medium text-foreground min-w-0">
            {format(month, 'MMMM')}
          </span>
          <Select
            value={String(month.getFullYear())}
            onValueChange={handleYearChange}
          >
            <SelectTrigger
              className="h-8 w-[100px] text-sm shrink-0"
              aria-label="Select year"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="max-h-[200px]">
              {years.map((year) => (
                <SelectItem key={year} value={String(year)}>
                  {year}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="p-3">
          <Calendar
            mode="single"
            selected={selected}
            onSelect={handleSelect}
            month={month}
            onMonthChange={handleMonthChange}
            initialFocus
            className="rounded-md border-0"
          />
        </div>
      </PopoverContent>
    </Popover>
  );
}

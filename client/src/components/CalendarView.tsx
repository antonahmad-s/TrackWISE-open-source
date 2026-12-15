import { useState, useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  ChevronLeft,
  ChevronRight,
  Calendar as CalendarIcon,
} from 'lucide-react';
import {
  format,
  startOfMonth,
  endOfMonth,
  eachDayOfInterval,
  isSameMonth,
  isSameDay,
  addMonths,
  subMonths,
  startOfWeek,
  endOfWeek,
} from 'date-fns';
import type { Bug } from '@shared/schema';
import type { BugWithRelations } from '@/lib/api';
import { Link } from 'wouter';
import { parseAPIDate } from '@/lib/date';

interface CalendarViewProps {
  bugs: Bug[] | BugWithRelations[];
  dateField?: string; // Custom date field to use (default: createdAt)
}

export default function CalendarView({ bugs, dateField }: CalendarViewProps) {
  const [currentMonth, setCurrentMonth] = useState(new Date());

  // Get start and end of the calendar view (including padding days)
  const monthStart = startOfMonth(currentMonth);
  const monthEnd = endOfMonth(currentMonth);
  const calendarStart = startOfWeek(monthStart);
  const calendarEnd = endOfWeek(monthEnd);

  // Get all days to display
  const calendarDays = eachDayOfInterval({
    start: calendarStart,
    end: calendarEnd,
  });

  // Group bugs by date
  const bugsByDate = useMemo(() => {
    const grouped: Record<string, Bug[]> = {};

    bugs.forEach((bug) => {
      let bugDate: Date;

      if (dateField && dateField !== 'createdAt') {
        // Use custom date field from customFields
        const customFields = bug.customFields
          ? typeof bug.customFields === 'string'
            ? JSON.parse(bug.customFields)
            : bug.customFields
          : {};

        const dateValue = customFields[dateField];
        if (!dateValue) return; // Skip if no date value

        bugDate = parseAPIDate(dateValue) || new Date(NaN);
        // More robust date validation
        if (
          isNaN(bugDate.getTime()) ||
          bugDate.getTime() === 0 ||
          bugDate.getFullYear() < 1900
        )
          return; // Skip invalid dates
      } else {
        // Use createdAt
        bugDate = parseAPIDate(bug.createdAt) || new Date(NaN);
      }

      const dateKey = format(bugDate, 'yyyy-MM-dd');
      if (!grouped[dateKey]) {
        grouped[dateKey] = [];
      }
      grouped[dateKey].push(bug);
    });

    return grouped;
  }, [bugs, dateField]);

  // Get bugs for a specific day
  const getBugsForDay = (day: Date) => {
    const dateKey = format(day, 'yyyy-MM-dd');
    return bugsByDate[dateKey] || [];
  };

  // Navigate months
  const previousMonth = () => setCurrentMonth(subMonths(currentMonth, 1));
  const nextMonth = () => setCurrentMonth(addMonths(currentMonth, 1));
  const goToToday = () => setCurrentMonth(new Date());

  // Get priority color
  const getPriorityColor = (priority: string) => {
    switch (priority) {
      case 'critical':
        return 'bg-red-500';
      case 'high':
        return 'bg-orange-500';
      case 'medium':
        return 'bg-yellow-500';
      case 'low':
        return 'bg-green-500';
      default:
        return 'bg-gray-500';
    }
  };

  const today = new Date();

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-2">
            <CalendarIcon className="h-5 w-5 text-primary" />
            <CardTitle>Calendar View</CardTitle>
          </div>
          <div className="flex items-center gap-2 justify-between sm:justify-end">
            <Button
              variant="outline"
              size="sm"
              onClick={goToToday}
              className="min-h-[48px]"
            >
              Today
            </Button>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="icon"
                onClick={previousMonth}
                className="min-h-[48px] min-w-[48px]"
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <div className="min-w-[120px] sm:min-w-[150px] text-center font-semibold text-sm sm:text-base">
                {format(currentMonth, 'MMMM yyyy')}
              </div>
              <Button
                variant="outline"
                size="icon"
                onClick={nextMonth}
                className="min-h-[48px] min-w-[48px]"
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {/* Calendar Grid */}
        <div className="grid grid-cols-7 gap-1 sm:gap-2">
          {/* Day headers */}
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => (
            <div
              key={day}
              className="text-center text-xs sm:text-sm font-semibold text-muted-foreground py-2"
            >
              <span className="hidden sm:inline">{day}</span>
              <span className="sm:hidden">{day[0]}</span>
            </div>
          ))}

          {/* Calendar days */}
          {calendarDays.map((day) => {
            const dayBugs = getBugsForDay(day);
            const isToday = isSameDay(day, today);
            const isCurrentMonth = isSameMonth(day, currentMonth);

            return (
              <div
                key={day.toString()}
                className={`min-h-[80px] sm:min-h-[100px] p-1 sm:p-2 rounded-lg border transition-colors ${
                  isToday
                    ? 'border-primary bg-primary/5'
                    : isCurrentMonth
                    ? 'border-border hover:bg-accent'
                    : 'border-border/50 bg-muted/20'
                }`}
              >
                {/* Day number */}
                <div
                  className={`text-xs sm:text-sm font-semibold mb-1 ${
                    isToday
                      ? 'text-primary'
                      : isCurrentMonth
                      ? 'text-foreground'
                      : 'text-muted-foreground'
                  }`}
                >
                  {format(day, 'd')}
                </div>

                {/* Bugs for this day */}
                <div className="space-y-1">
                  {dayBugs.slice(0, 2).map((bug) => (
                    <Link
                      key={bug.id}
                      href={`/bugs/${bug.id}`}
                      className="block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 rounded"
                    >
                      <div className="group relative">
                        <div
                          className={`text-[10px] sm:text-xs p-0.5 sm:p-1 rounded cursor-pointer hover:opacity-80 active:opacity-70 transition-opacity ${
                            bug.status === 'resolved' || bug.status === 'closed'
                              ? 'bg-green-100 dark:bg-green-900 text-green-800 dark:text-green-100'
                              : 'bg-blue-100 dark:bg-blue-900 text-blue-800 dark:text-blue-100'
                          }`}
                        >
                          <div className="flex items-center gap-1">
                            <div
                              className={`w-1 sm:w-1.5 h-1 sm:h-1.5 rounded-full ${getPriorityColor(
                                bug.priority
                              )}`}
                            />
                            <span className="truncate flex-1">
                              {bug.title.length > 15
                                ? bug.title.substring(0, 15) + '...'
                                : bug.title}
                            </span>
                          </div>
                        </div>
                        {/* Tooltip on hover */}
                        <div className="absolute left-0 top-full mt-1 hidden group-hover:block z-10 bg-popover text-popover-foreground border rounded-md shadow-lg p-2 min-w-[200px]">
                          <div className="text-xs font-semibold mb-1">
                            BUG-{bug.bugNumber}
                          </div>
                          <div className="text-xs mb-1">{bug.title}</div>
                          <div className="flex gap-1 flex-wrap">
                            <Badge variant="outline" className="text-xs">
                              {bug.priority}
                            </Badge>
                            <Badge variant="outline" className="text-xs">
                              {bug.status}
                            </Badge>
                          </div>
                        </div>
                      </div>
                    </Link>
                  ))}

                  {/* Show count if more bugs */}
                  {dayBugs.length > 2 && (
                    <div className="text-[10px] sm:text-xs text-muted-foreground text-center py-0.5 sm:py-1">
                      +{dayBugs.length - 2}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Legend */}
        <div className="mt-4 pt-4 border-t flex items-center gap-4 flex-wrap">
          <div className="text-sm font-semibold">Priority:</div>
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 rounded-full bg-red-500" />
            <span className="text-xs">Critical</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 rounded-full bg-orange-500" />
            <span className="text-xs">High</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 rounded-full bg-yellow-500" />
            <span className="text-xs">Medium</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 rounded-full bg-green-500" />
            <span className="text-xs">Low</span>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

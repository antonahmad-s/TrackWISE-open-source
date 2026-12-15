import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
} from '@/components/ui/pagination';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { useMemo } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from 'lucide-react';

interface DataTablePaginationProps {
  page: number;
  pageSize: number;
  totalItems: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  pageSizeOptions?: number[];
  className?: string;
  showNavigation?: boolean; // Show/hide pagination arrows (default: true)
}

type PaginationElement = number | 'ellipsis';

function buildPaginationRange(
  current: number,
  total: number
): PaginationElement[] {
  if (total <= 5) {
    return Array.from({ length: total }, (_, index) => index + 1);
  }

  const range: PaginationElement[] = [1];
  const siblings = 1;
  const leftSibling = Math.max(current - siblings, 2);
  const rightSibling = Math.min(current + siblings, total - 1);

  if (leftSibling > 2) {
    range.push('ellipsis');
  }

  for (let page = leftSibling; page <= rightSibling; page += 1) {
    range.push(page);
  }

  if (rightSibling < total - 1) {
    range.push('ellipsis');
  }

  range.push(total);
  return range;
}

export function DataTablePagination({
  page,
  pageSize,
  totalItems,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = [5, 10, 20, 50],
  className,
  showNavigation = true, // Default to showing navigation arrows
}: DataTablePaginationProps) {
  const pageCount = useMemo(() => {
    return Math.max(1, Math.ceil(totalItems / pageSize));
  }, [totalItems, pageSize]);

  const paginationRange = useMemo(() => {
    return buildPaginationRange(page, pageCount);
  }, [page, pageCount]);

  if (totalItems === 0) {
    return null;
  }

  const startItem = (page - 1) * pageSize + 1;
  const endItem = Math.min(totalItems, page * pageSize);

  const handlePageChange = (nextPage: number) => {
    if (nextPage < 1 || nextPage > pageCount || nextPage === page) return;
    onPageChange(nextPage);
  };

  const handlePageSizeChange = (value: string) => {
    const newSize = Number(value);
    if (!Number.isNaN(newSize)) {
      onPageSizeChange(newSize);
    }
  };

  const baseButtonClasses =
    'h-9 w-9 rounded-full border border-input bg-background text-sm flex items-center justify-center hover:bg-accent hover:text-accent-foreground transition-colors';
  const disabledClasses = 'opacity-50 pointer-events-none';

  return (
    <div
      className={cn(
        'flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between',
        className
      )}
    >
      <div className="text-sm text-muted-foreground">
        Showing <span className="font-medium">{startItem}</span> to{' '}
        <span className="font-medium">{endItem}</span> of{' '}
        <span className="font-medium">{totalItems}</span>
      </div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
        {showNavigation && (
          <Pagination className="justify-end">
            <PaginationContent className="flex-wrap gap-2">
              <PaginationItem>
                <PaginationLink
                  href="#"
                  size="icon"
                  aria-label="First page"
                  onClick={(event) => {
                    event.preventDefault();
                    handlePageChange(1);
                  }}
                  className={cn(
                    baseButtonClasses,
                    (page === 1 || pageCount <= 1) && disabledClasses
                  )}
                >
                  <ChevronsLeft className="h-4 w-4" />
                </PaginationLink>
              </PaginationItem>
              <PaginationItem>
                <PaginationLink
                  href="#"
                  size="icon"
                  aria-label="Previous page"
                  onClick={(event) => {
                    event.preventDefault();
                    handlePageChange(page - 1);
                  }}
                  className={cn(
                    baseButtonClasses,
                    (page === 1 || pageCount <= 1) && disabledClasses
                  )}
                >
                  <ChevronLeft className="h-4 w-4" />
                </PaginationLink>
              </PaginationItem>
              {pageCount > 1 &&
                paginationRange.map((item, index) => (
                  <PaginationItem key={`${item}-${index}`}>
                    {item === 'ellipsis' ? (
                      <PaginationEllipsis className="h-9 w-9" />
                    ) : (
                      <PaginationLink
                        href="#"
                        size="icon"
                        isActive={item === page}
                        onClick={(event) => {
                          event.preventDefault();
                          handlePageChange(item);
                        }}
                        className={cn(
                          baseButtonClasses,
                          item === page &&
                            'bg-primary text-primary-foreground border-primary'
                        )}
                      >
                        {item}
                      </PaginationLink>
                    )}
                  </PaginationItem>
                ))}
              <PaginationItem>
                <PaginationLink
                  href="#"
                  size="icon"
                  aria-label="Next page"
                  onClick={(event) => {
                    event.preventDefault();
                    handlePageChange(page + 1);
                  }}
                  className={cn(
                    baseButtonClasses,
                    (page === pageCount || pageCount <= 1) && disabledClasses
                  )}
                >
                  <ChevronRight className="h-4 w-4" />
                </PaginationLink>
              </PaginationItem>
              <PaginationItem>
                <PaginationLink
                  href="#"
                  size="icon"
                  aria-label="Last page"
                  onClick={(event) => {
                    event.preventDefault();
                    handlePageChange(pageCount);
                  }}
                  className={cn(
                    baseButtonClasses,
                    (page === pageCount || pageCount <= 1) && disabledClasses
                  )}
                >
                  <ChevronsRight className="h-4 w-4" />
                </PaginationLink>
              </PaginationItem>
            </PaginationContent>
          </Pagination>
        )}
        <div className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">Rows per page</span>
          <Select value={String(pageSize)} onValueChange={handlePageSizeChange}>
            <SelectTrigger className="h-9 w-[84px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {pageSizeOptions.map((option) => (
                <SelectItem key={option} value={String(option)}>
                  {option}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
    </div>
  );
}

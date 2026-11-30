import { useVirtualizer } from '@tanstack/react-virtual';
import { ArrowDown, ArrowUp, ArrowUpDown, ArrowUpRight, CheckSquare, ChevronLeft, ChevronRight, Search, X } from 'lucide-react';
import { useId, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useInRouterContext, useNavigate } from 'react-router-dom';
import { cn } from '../../lib/cn.ts';
import { useCountUp, usePointerTilt } from '../../lib/motion.ts';
import { Button, EmptyState, Skeleton } from '../primitives/index.ts';

export interface SearchInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  label?: string;
  className?: string;
}

export function SearchInput({
  value,
  onChange,
  placeholder = 'Search records...',
  label = 'Search',
  className,
}: SearchInputProps) {
  const inputId = useId();
  return (
    <div className={cn('relative flex-1 min-w-[200px]', className)}>
      <label className="sr-only" htmlFor={inputId}>
        {label}
      </label>
      <Search
        aria-hidden="true"
        className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted-foreground)]"
      />
      <input
        id={inputId}
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className="w-full min-h-[44px] rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-elevated)] pl-10 pr-10 py-2 text-sm text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] hover:border-[var(--border-strong)] transition-colors"
      />
      {value.length > 0 && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="Clear search"
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded-[var(--radius-sm)] p-2 text-[var(--muted-foreground)] hover:bg-[var(--surface-muted)] cursor-pointer"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

export interface FilterOption {
  value: string;
  label: string;
}

export interface FilterToolbarProps {
  search: string;
  onSearchChange: (value: string) => void;
  searchPlaceholder?: string;
  statusFilter?: string;
  onStatusFilterChange?: (value: string) => void;
  statusOptions?: readonly FilterOption[];
  extraActions?: ReactNode;
  className?: string;
}

export function FilterToolbar({
  search,
  onSearchChange,
  searchPlaceholder,
  statusFilter,
  onStatusFilterChange,
  statusOptions,
  extraActions,
  className,
}: FilterToolbarProps) {
  return (
    <div
      className={cn(
        'glass-card rise flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between',
        className,
      )}
    >
      <div className="flex flex-1 flex-col gap-3 sm:flex-row sm:items-center">
        <SearchInput
          value={search}
          onChange={onSearchChange}
          placeholder={searchPlaceholder}
        />
        {statusOptions && onStatusFilterChange && (
          <div
            role="group"
            aria-label="Filter by status"
            className="seg"
          >
            {statusOptions.map((opt) => {
              const active = statusFilter === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onStatusFilterChange(opt.value)}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        )}
      </div>
      {extraActions && <div className="flex flex-wrap items-center gap-2 shrink-0">{extraActions}</div>}
    </div>
  );
}

export interface PaginationBarProps {
  page: number;
  totalPages: number;
  totalItems: number;
  onPageChange: (page: number) => void;
}

export function PaginationBar({
  page,
  totalPages,
  totalItems,
  onPageChange,
}: PaginationBarProps) {
  return (
    <nav
      aria-label="Pagination"
      className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] px-4 py-3 text-xs text-[var(--muted-foreground)]"
    >
      <span className="font-mono tabular-nums">
        Page {page} of {totalPages} · {totalItems} total
      </span>
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={page <= 1}
          disabledReason="Already on the first page"
          leftIcon={<ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />}
          onClick={() => onPageChange(page - 1)}
        >
          Previous
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={page >= totalPages}
          disabledReason="Already on the last page"
          rightIcon={<ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />}
          onClick={() => onPageChange(page + 1)}
        >
          Next
        </Button>
      </div>
    </nav>
  );
}

export interface DataColumn<TRow> {
  key: string;
  header: string;
  align?: 'left' | 'right';
  sortable?: boolean;
  sortValue?: (row: TRow) => string | number;
  mobilePriority?: 'primary' | 'secondary' | 'hidden';
  render: (row: TRow) => ReactNode;
}

export interface DataTableProps<TRow> {
  caption: string;
  rows: readonly TRow[];
  columns: readonly DataColumn<TRow>[];
  getRowKey: (row: TRow) => string | number;
  onRowClick?: (row: TRow) => void;
  selectable?: boolean;
  selectedKeys?: ReadonlySet<string | number>;
  onSelectionChange?: (nextKeys: Set<string | number>) => void;
  isRowSelectable?: (row: TRow) => boolean;
  isLoading?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyActionLabel?: string;
  onEmptyAction?: () => void;
}

export function DataTable<TRow>({
  caption,
  rows,
  columns,
  getRowKey,
  onRowClick,
  selectable = false,
  selectedKeys,
  onSelectionChange,
  isRowSelectable,
  isLoading = false,
  emptyTitle = 'No matching records',
  emptyDescription = 'Adjust your filters or add a new entry to populate this view.',
  emptyActionLabel,
  onEmptyAction,
}: DataTableProps<TRow>) {
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  const sortedRows = useMemo(() => {
    if (!sortKey) {
      return [...rows];
    }
    const col = columns.find((c) => c.key === sortKey);
    if (!col?.sortValue) {
      return [...rows];
    }
    const accessor = col.sortValue;
    return [...rows].sort((a, b) => {
      const av = accessor(a);
      const bv = accessor(b);
      if (av < bv) return sortDir === 'asc' ? -1 : 1;
      if (av > bv) return sortDir === 'asc' ? 1 : -1;
      return 0;
    });
  }, [rows, columns, sortKey, sortDir]);

  const selectableKeys = useMemo(() => {
    if (!selectable) return [] as Array<string | number>;
    return sortedRows
      .filter((r) => (isRowSelectable ? isRowSelectable(r) : true))
      .map((r) => getRowKey(r));
  }, [selectable, sortedRows, isRowSelectable, getRowKey]);

  const selectedVisibleCount = useMemo(() => {
    if (!selectable || !selectedKeys) return 0;
    return selectableKeys.filter((k) => selectedKeys.has(k)).length;
  }, [selectable, selectedKeys, selectableKeys]);

  const allVisibleSelected =
    selectable && selectableKeys.length > 0 && selectedVisibleCount === selectableKeys.length;

  const toggleAllVisible = () => {
    if (!onSelectionChange) return;
    const next = new Set(selectedKeys ?? []);
    if (allVisibleSelected) {
      for (const k of selectableKeys) next.delete(k);
    } else {
      for (const k of selectableKeys) next.add(k);
    }
    onSelectionChange(next);
  };

  const toggleSingleRow = (key: string | number) => {
    if (!onSelectionChange) return;
    const next = new Set(selectedKeys ?? []);
    if (next.has(key)) {
      next.delete(key);
    } else {
      next.add(key);
    }
    onSelectionChange(next);
  };

  const useVirtual = sortedRows.length > 50;
  const rowVirtualizer = useVirtualizer({
    count: sortedRows.length,
    getScrollElement: () => scrollContainerRef.current,
    estimateSize: () => 58,
    overscan: 10,
    enabled: useVirtual,
  });
  const virtualItems = useVirtual ? rowVirtualizer.getVirtualItems() : [];
  const totalVirtualSize = useVirtual ? rowVirtualizer.getTotalSize() : 0;
  const paddingTop = virtualItems.length > 0 ? virtualItems[0]!.start : 0;
  const paddingBottom =
    virtualItems.length > 0 ? Math.max(0, totalVirtualSize - virtualItems[virtualItems.length - 1]!.end) : 0;
  const totalColCount = columns.length + (selectable ? 1 : 0);

  const handleSort = (col: DataColumn<TRow>): void => {
    if (!col.sortable) return;
    if (sortKey === col.key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(col.key);
      setSortDir('asc');
    }
  };

  if (isLoading) {
    return (
      <div className="glass-card space-y-2 p-4">
        {Array.from({ length: 5 }).map((_, idx) => (
          <Skeleton key={idx} className="h-11 w-full" />
        ))}
      </div>
    );
  }

  if (sortedRows.length === 0) {
    return (
      <EmptyState
        title={emptyTitle}
        description={emptyDescription}
        actionLabel={emptyActionLabel}
        onAction={onEmptyAction}
      />
    );
  }

  const visibleMobileColumns = columns.filter((c) => c.mobilePriority !== 'hidden');

  return (
    <div className="glass-card overflow-hidden">
      {/* Mobile Card List (< md) */}
      <div className="divide-y divide-[var(--border)] md:hidden">
        {sortedRows.map((row) => {
          const rowKey = getRowKey(row);
          const rowCanSelect = selectable && (isRowSelectable ? isRowSelectable(row) : true);
          const isSelected = Boolean(selectable && selectedKeys?.has(rowKey));
          return (
            <div
              key={rowKey}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              className={cn(
                'flex flex-col gap-2 p-4 transition-colors',
                onRowClick && 'cursor-pointer hover:bg-[var(--surface-muted)]',
                isSelected && 'bg-[var(--accent-surface)]/45',
              )}
            >
              {selectable && (
                <div
                  className="flex items-center justify-between border-b border-[var(--border)] pb-2 mb-1"
                  onClick={(e) => e.stopPropagation()}
                >
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--muted-foreground)] cursor-pointer min-h-[36px]">
                    <input
                      type="checkbox"
                      disabled={!rowCanSelect}
                      checked={isSelected}
                      onChange={() => toggleSingleRow(rowKey)}
                      aria-label={`Select row ${rowKey}`}
                      className="h-4 w-4 rounded border-[var(--border-strong)] accent-[var(--primary)] cursor-pointer"
                    />
                    <span>Select for batch action</span>
                  </label>
                </div>
              )}
              {visibleMobileColumns.map((col) => (
                <div key={col.key} className="flex items-center justify-between gap-3 text-sm">
                  <span className="text-xs font-medium text-[var(--muted-foreground)]">
                    {col.header}
                  </span>
                  <div className="text-right font-medium text-[var(--foreground)]">
                    {col.render(row)}
                  </div>
                </div>
              ))}
            </div>
          );
        })}
      </div>

      {/* Desktop High-Density Table (>= md) — steady glass surface without tilt */}
      <div
        ref={scrollContainerRef}
        tabIndex={useVirtual ? 0 : undefined}
        aria-label={useVirtual ? `${caption} scrollable table` : undefined}
        className={cn(
          'hidden md:block overflow-x-auto bg-[var(--glass2)]',
          useVirtual && 'max-h-[560px] overflow-y-auto overscroll-contain',
        )}
      >
        <table className="w-full border-collapse text-left text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead
            className={cn(
              'border-b border-[var(--border)] bg-[var(--surface-muted)]',
              useVirtual && 'sticky top-0 z-10 shadow-[0_1px_0_var(--border)]',
            )}
          >
            <tr>
              {selectable && (
                <th scope="col" className="w-10 px-3 py-3">
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    disabled={selectableKeys.length === 0}
                    onChange={toggleAllVisible}
                    aria-label="Select all visible rows"
                    className="h-4 w-4 rounded border-[var(--border-strong)] accent-[var(--primary)] cursor-pointer"
                  />
                </th>
              )}
              {columns.map((col) => {
                const isSorted = sortKey === col.key;
                const ariaSort = col.sortable
                  ? isSorted
                    ? sortDir === 'asc'
                      ? 'ascending'
                      : 'descending'
                    : 'none'
                  : undefined;

                return (
                  <th
                    key={col.key}
                    scope="col"
                    aria-sort={ariaSort}
                    className={cn(
                      'px-4 py-3 text-xs font-semibold tracking-wide text-[var(--muted-foreground)] whitespace-nowrap',
                      col.align === 'right' && 'text-right',
                    )}
                  >
                    {col.sortable ? (
                      <button
                        type="button"
                        onClick={() => handleSort(col)}
                        className={cn(
                          'inline-flex items-center gap-1.5 hover:text-[var(--foreground)] cursor-pointer',
                          col.align === 'right' && 'flex-row-reverse',
                        )}
                      >
                        <span>{col.header}</span>
                        {isSorted ? (
                          sortDir === 'asc' ? (
                            <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                          )
                        ) : (
                          <ArrowUpDown className="h-3.5 w-3.5 opacity-60" aria-hidden="true" />
                        )}
                      </button>
                    ) : (
                      col.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {useVirtual ? (
              <>
                {paddingTop > 0 && (
                  <tr aria-hidden="true">
                    <td colSpan={totalColCount} style={{ height: `${paddingTop}px`, padding: 0, border: 0 }} />
                  </tr>
                )}
                {virtualItems.map((virtualRow) => {
                  const row = sortedRows[virtualRow.index];
                  if (!row) return null;
                  const rowKey = getRowKey(row);
                  const rowCanSelect = selectable && (isRowSelectable ? isRowSelectable(row) : true);
                  const isSelected = Boolean(selectable && selectedKeys?.has(rowKey));
                  return (
                    <tr
                      key={rowKey}
                      ref={rowVirtualizer.measureElement}
                      data-index={virtualRow.index}
                      data-sel={isSelected ? 'true' : undefined}
                      onClick={onRowClick ? () => onRowClick(row) : undefined}
                      className={cn(
                        'transition-colors',
                        onRowClick && 'cursor-pointer hover:bg-[var(--surface-muted)]',
                      )}
                    >
                      {selectable && (
                        <td
                          className="w-10 px-3 py-3"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="checkbox"
                            disabled={!rowCanSelect}
                            checked={isSelected}
                            onChange={() => toggleSingleRow(rowKey)}
                            aria-label={`Select row ${rowKey}`}
                            className="h-5 w-5 rounded border-[var(--border-strong)] accent-[var(--primary)] cursor-pointer"
                          />
                        </td>
                      )}
                      {columns.map((col) => (
                        <td
                          key={col.key}
                          className={cn(
                            'px-4 py-3 text-[var(--foreground)]',
                            col.align === 'right' && 'text-right tabular-nums',
                          )}
                        >
                          {col.render(row)}
                        </td>
                      ))}
                    </tr>
                  );
                })}
                {paddingBottom > 0 && (
                  <tr aria-hidden="true">
                    <td colSpan={totalColCount} style={{ height: `${paddingBottom}px`, padding: 0, border: 0 }} />
                  </tr>
                )}
              </>
            ) : sortedRows.map((row) => {
                  const rowKey = getRowKey(row);
                  const rowCanSelect = selectable && (isRowSelectable ? isRowSelectable(row) : true);
                  const isSelected = Boolean(selectable && selectedKeys?.has(rowKey));
                  return (
                    <tr
                      key={rowKey}
                      data-sel={isSelected ? 'true' : undefined}
                      onClick={onRowClick ? () => onRowClick(row) : undefined}
                      className={cn(
                        'transition-colors',
                        onRowClick && 'cursor-pointer hover:bg-[var(--surface-muted)]',
                      )}
                    >
                      {selectable && (
                        <td
                          className="w-10 px-3 py-3"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="checkbox"
                            disabled={!rowCanSelect}
                            checked={isSelected}
                            onChange={() => toggleSingleRow(rowKey)}
                            aria-label={`Select row ${rowKey}`}
                            className="h-5 w-5 rounded border-[var(--border-strong)] accent-[var(--primary)] cursor-pointer"
                          />
                        </td>
                      )}
                      {columns.map((col) => (
                        <td
                          key={col.key}
                          className={cn(
                            'px-4 py-3 text-[var(--foreground)]',
                            col.align === 'right' && 'text-right tabular-nums',
                          )}
                        >
                          {col.render(row)}
                        </td>
                      ))}
                    </tr>
                  );
                })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export interface KpiMetricTileProps {
  label: string;
  value: string | number;
  context: string;
  icon?: ReactNode;
  className?: string;
  staggerMs?: number;
  tilt?: boolean;
  to?: string;
  onClick?: () => void;
}

function KpiDisplayValue({ value }: { value: string | number }) {
  const numericMatch =
    typeof value === 'number'
      ? { num: value, suffix: '' }
      : typeof value === 'string' && /^\d+$/.test(value.trim())
        ? { num: Number(value.trim()), suffix: '' }
        : typeof value === 'string' && /^(\d+)%$/.test(value.trim())
          ? { num: Number(value.trim().slice(0, -1)), suffix: '%' }
          : null;

  const animated = useCountUp(numericMatch ? numericMatch.num : 0, 850);

  if (!numericMatch) {
    return <>{value}</>;
  }
  return (
    <>
      {animated}
      {numericMatch.suffix}
    </>
  );
}

function KpiMetricTileBase({
  label,
  value,
  context,
  icon,
  className,
  staggerMs = 0,
  tilt = false,
  onActivate,
}: Omit<KpiMetricTileProps, 'to' | 'onClick'> & { onActivate?: () => void }) {
  const { ref, onPointerMove, onPointerLeave, isTiltActive } = usePointerTilt<HTMLDivElement>(tilt);
  const style: CSSProperties = { '--d': `${staggerMs}ms` } as CSSProperties;

  const body = (
    <>
      <i className="kpi-orb" aria-hidden="true" />
      <div className="relative flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[var(--muted-foreground)]">{label}</span>
        <span className="inline-flex items-center gap-1.5 text-[var(--primary)]">
          {icon}
          {onActivate && (
            <ArrowUpRight
              aria-hidden="true"
              className="h-3.5 w-3.5 opacity-45 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100"
            />
          )}
        </span>
      </div>
      <div className="relative font-mono text-3xl font-bold tracking-tight tabular-nums text-[var(--foreground)]">
        <KpiDisplayValue value={value} />
      </div>
      <p className="relative text-xs text-[var(--muted-foreground)]">{context}</p>
    </>
  );

  if (onActivate) {
    return (
      <button
        type="button"
        onClick={onActivate}
        aria-label={`${label}: ${value}. ${context}`}
        style={style}
        className={cn(
          'group glass-card rise flex w-full flex-col justify-between gap-2 p-5 text-left cursor-pointer transition-colors hover:border-[var(--primary)]/50 hover:bg-[var(--surface-elevated)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] focus-visible:ring-offset-2',
          className,
        )}
      >
        {body}
      </button>
    );
  }

  return (
    <div
      ref={ref}
      data-tilt={isTiltActive ? '' : undefined}
      onPointerMove={isTiltActive ? onPointerMove : undefined}
      onPointerLeave={isTiltActive ? onPointerLeave : undefined}
      style={style}
      className={cn(
        'glass-card rise flex flex-col justify-between gap-2 p-5',
        className,
      )}
    >
      {body}
    </div>
  );
}

function RouterKpiMetricTile({
  to,
  onClick,
  ...rest
}: KpiMetricTileProps & { to: string }) {
  const navigate = useNavigate();
  return (
    <KpiMetricTileBase
      {...rest}
      onActivate={() => {
        onClick?.();
        navigate(to);
      }}
    />
  );
}

export function KpiMetricTile({
  to,
  onClick,
  ...rest
}: KpiMetricTileProps) {
  const inRouter = useInRouterContext();
  if (to && inRouter) {
    return <RouterKpiMetricTile {...rest} to={to} onClick={onClick} />;
  }
  return <KpiMetricTileBase {...rest} onActivate={onClick} />;
}

export interface FloatingSelectionDockProps {
  selectedCount: number;
  itemLabel: string;
  onClear: () => void;
  actions: ReactNode;
  className?: string;
}

export function FloatingSelectionDock({
  selectedCount,
  itemLabel,
  onClear,
  actions,
  className,
}: FloatingSelectionDockProps) {
  if (selectedCount <= 0) {
    return null;
  }

  return (
    <div
      role="region"
      aria-label="Bulk selection actions"
      className={cn(
        'dock glass-popover rise rounded-[var(--radius-lg)] border-[var(--primary)]/50',
        className,
      )}
    >
      <div className="flex items-center gap-2.5" aria-live="polite">
        <CheckSquare className="h-4 w-4 text-[var(--primary)] shrink-0" aria-hidden="true" />
        <span className="font-mono text-xs font-semibold tabular-nums text-[var(--foreground)]">
          {selectedCount} {itemLabel} selected
        </span>
        <button
          type="button"
          onClick={onClear}
          className="inline-flex min-h-[36px] items-center gap-1 rounded-full px-2.5 text-xs font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer"
        >
          <X className="h-3 w-3" aria-hidden="true" />
          Clear
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-2">{actions}</div>
    </div>
  );
}

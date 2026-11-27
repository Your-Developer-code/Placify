import { BarChart3, Table2 } from 'lucide-react';
import { useId, useMemo, useState, type ReactNode } from 'react';
import { cn } from '../../lib/cn.ts';
import { useCountUp } from '../../lib/motion.ts';
import { EmptyState, Heading, SurfaceCard, Text } from '../primitives/index.ts';
import { DataTable, type DataColumn } from './DataDisplay.tsx';

export type ChartTableViewMode = 'chart' | 'table';

export interface ChartTableCardProps<TRow> {
  title: string;
  subtitle?: string;
  rows: readonly TRow[];
  columns: readonly DataColumn<TRow>[];
  getRowKey: (row: TRow) => string | number;
  tableCaption: string;
  renderChart: () => ReactNode;
  defaultView?: ChartTableViewMode;
  headerExtras?: ReactNode;
  onRowClick?: (row: TRow) => void;
  emptyTitle?: string;
  emptyDescription?: string;
  className?: string;
  tilt?: boolean;
  staggerMs?: number;
}

export function ChartTableCard<TRow>({
  title,
  subtitle,
  rows,
  columns,
  getRowKey,
  tableCaption,
  renderChart,
  defaultView = 'chart',
  headerExtras,
  onRowClick,
  emptyTitle = 'No metrics available yet',
  emptyDescription = 'Records will populate this chart and table automatically once activity is logged.',
  className,
  tilt = false,
  staggerMs = 120,
}: ChartTableCardProps<TRow>) {
  const [viewMode, setViewMode] = useState<ChartTableViewMode>(defaultView);

  return (
    <SurfaceCard tilt={tilt} staggerMs={staggerMs} className={cn('space-y-4', className)}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <Heading level={2}>{title}</Heading>
          {subtitle && (
            <Text muted size="xs" className="mt-1">
              {subtitle}
            </Text>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {headerExtras}
          <div
            role="group"
            aria-label={`${title} view mode`}
            className="seg"
          >
            <button
              type="button"
              aria-pressed={viewMode === 'chart'}
              onClick={() => setViewMode('chart')}
              className="inline-flex items-center gap-1.5"
            >
              <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Chart</span>
            </button>
            <button
              type="button"
              aria-pressed={viewMode === 'table'}
              onClick={() => setViewMode('table')}
              className="inline-flex items-center gap-1.5"
            >
              <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Table</span>
            </button>
          </div>
        </div>
      </div>

      {rows.length === 0 ? (
        <EmptyState title={emptyTitle} description={emptyDescription} />
      ) : viewMode === 'chart' ? (
        renderChart()
      ) : (
        <DataTable
          caption={tableCaption}
          rows={rows}
          columns={columns}
          getRowKey={getRowKey}
          onRowClick={onRowClick}
          emptyTitle={emptyTitle}
          emptyDescription={emptyDescription}
        />
      )}
    </SurfaceCard>
  );
}

/* ============================================================================
 * Template Visual Primitives (Readiness Ring, Self-Drawing Sparkline, Bar List)
 * ========================================================================== */

export function ReadinessRingGraphic({
  value,
  max = 100,
  sublabel = 'out of 100',
  ariaLabel,
}: {
  value: number;
  max?: number;
  sublabel?: string;
  ariaLabel: string;
}) {
  const clamped = Math.max(0, Math.min(max, value));
  const pct = max > 0 ? Math.round((clamped / max) * 100) : 0;
  const animatedScore = useCountUp(clamped, 900);
  const dashOffset = Math.max(0, 100 - pct);

  return (
    <div className="ringwrap">
      <svg
        className="ring"
        viewBox="0 0 120 120"
        role="img"
        aria-label={ariaLabel}
      >
        <defs>
          <linearGradient id="readiness-ring-grad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="var(--acc)" />
            <stop offset="100%" stopColor="var(--acc2)" />
          </linearGradient>
        </defs>
        <circle className="bg" cx="60" cy="60" r="52" pathLength={100} />
        <circle
          className="fg"
          cx="60"
          cy="60"
          r="52"
          pathLength={100}
          stroke="url(#readiness-ring-grad)"
          style={{ strokeDashoffset: dashOffset, filter: 'drop-shadow(0 0 6px var(--glow))' }}
        />
      </svg>
      <p className="score">
        <b>{animatedScore}</b>
        <small>{sublabel}</small>
      </p>
    </div>
  );
}

export function TrendSparkline({
  points,
  ariaLabel,
}: {
  points: readonly number[];
  ariaLabel: string;
}) {
  const pathData = useMemo(() => {
    if (points.length === 0) return '';
    if (points.length === 1) return 'M5 30 L195 30';
    const min = Math.min(...points);
    const max = Math.max(...points);
    const span = Math.max(1, max - min);
    const stepX = 190 / (points.length - 1);
    return points
      .map((val, idx) => {
        const x = (5 + idx * stepX).toFixed(1);
        const y = (52 - ((val - min) / span) * 42).toFixed(1);
        return `${idx === 0 ? 'M' : 'L'}${x} ${y}`;
      })
      .join(' ');
  }, [points]);

  if (!pathData) return null;

  return (
    <svg
      className="sparkline"
      viewBox="0 0 200 60"
      preserveAspectRatio="none"
      role="img"
      aria-label={ariaLabel}
    >
      <path d={pathData} pathLength={1} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/* ============================================================================
 * Responsive SVG & Interactive Spatial Charts (Black, Blue & White Palette)
 * ========================================================================== */

export interface BarDatum {
  id: string;
  label: string;
  shortLabel?: string;
  value: number;
  secondaryValue?: number;
  valueLabel?: string;
  secondaryLabel?: string;
  detail?: string;
  color?: string;
}

export function HorizontalBarChart({
  items,
  primaryLabel = 'Count',
  secondaryLabel,
  maxOverride,
  ariaLabel,
}: {
  items: readonly BarDatum[];
  primaryLabel?: string;
  secondaryLabel?: string;
  maxOverride?: number;
  ariaLabel: string;
}) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [showPrimary, setShowPrimary] = useState(true);
  const [showSecondary, setShowSecondary] = useState(true);

  const hasSecondary = Boolean(secondaryLabel) && items.some((i) => i.secondaryValue !== undefined);

  const maxVal = useMemo(() => {
    if (maxOverride && maxOverride > 0) return maxOverride;
    const rawMax = Math.max(
      1,
      ...items.flatMap((d) => [
        showPrimary ? d.value : 0,
        hasSecondary && showSecondary ? (d.secondaryValue ?? 0) : 0,
      ]),
    );
    return rawMax;
  }, [items, maxOverride, showPrimary, showSecondary, hasSecondary]);

  const hoveredItem = items.find((i) => i.id === hoveredId) ?? null;

  const togglePrimary = () => {
    if (showPrimary && (!hasSecondary || !showSecondary)) return;
    setShowPrimary((prev) => !prev);
  };

  const toggleSecondary = () => {
    if (showSecondary && !showPrimary) return;
    setShowSecondary((prev) => !prev);
  };

  return (
    <div className="space-y-3" role="region" aria-label={ariaLabel}>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted-foreground)]">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={showPrimary}
            onClick={togglePrimary}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
              showPrimary
                ? 'border-[var(--line-strong)] bg-[var(--accent-surface)] text-[var(--foreground)]'
                : 'border-[var(--border)] text-[var(--muted-foreground)] opacity-60',
            )}
          >
            <span className="h-2.5 w-2.5 rounded-full bg-[var(--primary)]" aria-hidden="true" />
            <span>{primaryLabel}</span>
          </button>
          {hasSecondary && secondaryLabel && (
            <button
              type="button"
              aria-pressed={showSecondary}
              onClick={toggleSecondary}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
                showSecondary
                  ? 'border-[var(--line-strong)] bg-[var(--surface-muted)] text-[var(--foreground)]'
                  : 'border-[var(--border)] text-[var(--muted-foreground)] opacity-60',
              )}
            >
              <span className="h-2.5 w-2.5 rounded-full bg-[var(--acc2)]" aria-hidden="true" />
              <span>{secondaryLabel}</span>
            </button>
          )}
        </div>
        <span className="font-mono text-[11px] tabular-nums min-h-[16px] text-[var(--foreground)]">
          {hoveredItem
            ? `${hoveredItem.label}: ${hoveredItem.valueLabel ?? hoveredItem.value}${
                hoveredItem.detail ? ` · ${hoveredItem.detail}` : ''
              }`
            : 'Hover or focus a row to inspect'}
        </span>
      </div>

      <div className="space-y-2.5">
        {items.map((item) => {
          const primaryPct = Math.max(2, Math.min(100, Math.round((item.value / maxVal) * 100)));
          const secondaryPct =
            hasSecondary && item.secondaryValue !== undefined
              ? Math.max(2, Math.min(100, Math.round((item.secondaryValue / maxVal) * 100)))
              : null;
          const isHovered = hoveredId === item.id;

          return (
            <div
              key={item.id}
              tabIndex={0}
              onMouseEnter={() => setHoveredId(item.id)}
              onMouseLeave={() => setHoveredId(null)}
              onFocus={() => setHoveredId(item.id)}
              onBlur={() => setHoveredId(null)}
              className={cn(
                'rounded-[var(--radius-md)] border px-3.5 py-2.5 transition-colors outline-none',
                isHovered
                  ? 'border-[var(--primary)] bg-[var(--accent-surface)]'
                  : 'border-[var(--border)] bg-[var(--surface-elevated)]',
              )}
            >
              <div className="flex items-center justify-between gap-3 text-xs">
                <span className="font-semibold text-[var(--foreground)] truncate">{item.label}</span>
                <div className="flex items-center gap-2 font-mono tabular-nums shrink-0">
                  {showPrimary && (
                    <span className="font-semibold text-[var(--foreground)]">
                      {item.valueLabel ?? item.value}
                    </span>
                  )}
                  {hasSecondary && showSecondary && item.secondaryLabel && (
                    <>
                      {showPrimary && <span aria-hidden="true" className="text-[var(--muted-foreground)]">/</span>}
                      <span className="font-semibold text-[var(--acc2)]">
                        {item.secondaryLabel}
                      </span>
                    </>
                  )}
                </div>
              </div>

              <div className="mt-2 space-y-1.5">
                {showPrimary && (
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--border)]">
                    <div
                      className="bar-fill-animated h-full rounded-full transition-[width] duration-200"
                      style={{
                        width: `${primaryPct}%`,
                        background: item.color ?? undefined,
                      }}
                    />
                  </div>
                )}
                {showSecondary && secondaryPct !== null && (
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--border)]">
                    <div
                      className="bar-fill-animated h-full rounded-full transition-[width] duration-200"
                      style={{
                        width: `${secondaryPct}%`,
                        background: 'linear-gradient(90deg, var(--acc2), #93c5fd)',
                      }}
                    />
                  </div>
                )}
              </div>

              {item.detail && (
                <p className="mt-1.5 text-[11px] text-[var(--muted-foreground)] truncate">
                  {item.detail}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function VerticalBarChart({
  items,
  primaryLabel,
  secondaryLabel,
  formatValue = (v) => String(v),
  ariaLabel,
}: {
  items: readonly BarDatum[];
  primaryLabel: string;
  secondaryLabel?: string;
  formatValue?: (val: number) => string;
  ariaLabel: string;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [showPrimary, setShowPrimary] = useState(true);
  const [showSecondary, setShowSecondary] = useState(true);
  const gradId = useId();

  const hasSecondary = Boolean(secondaryLabel) && items.some((i) => i.secondaryValue !== undefined);
  const maxVal = useMemo(() => {
    const raw = Math.max(
      1,
      ...items.flatMap((d) => [
        showPrimary ? d.value : 0,
        hasSecondary && showSecondary ? (d.secondaryValue ?? 0) : 0,
      ]),
    );
    return raw * 1.18;
  }, [items, showPrimary, showSecondary, hasSecondary]);

  const width = 640;
  const height = 260;
  const padLeft = 52;
  const padRight = 20;
  const padTop = 28;
  const padBottom = 46;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;
  const groupW = chartW / Math.max(1, items.length);

  const ticks = [0, 0.25, 0.5, 0.75, 1];
  const hovered = hoveredIdx !== null ? items[hoveredIdx] : null;
  const hoveredXPercent =
    hoveredIdx !== null
      ? Math.max(18, Math.min(82, ((padLeft + groupW * hoveredIdx + groupW / 2) / width) * 100))
      : 50;

  const togglePrimary = () => {
    if (showPrimary && (!hasSecondary || !showSecondary)) return;
    setShowPrimary((prev) => !prev);
  };

  const toggleSecondary = () => {
    if (showSecondary && !showPrimary) return;
    setShowSecondary((prev) => !prev);
  };

  return (
    <div className="space-y-3" role="region" aria-label={ariaLabel}>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted-foreground)]">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={showPrimary}
            onClick={togglePrimary}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
              showPrimary
                ? 'border-[var(--line-strong)] bg-[var(--accent-surface)] text-[var(--foreground)]'
                : 'border-[var(--border)] text-[var(--muted-foreground)] opacity-60',
            )}
          >
            <span className="h-2.5 w-2.5 rounded-full bg-[var(--primary)]" aria-hidden="true" />
            <span>{primaryLabel}</span>
          </button>
          {hasSecondary && secondaryLabel && (
            <button
              type="button"
              aria-pressed={showSecondary}
              onClick={toggleSecondary}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
                showSecondary
                  ? 'border-[var(--line-strong)] bg-[var(--surface-muted)] text-[var(--foreground)]'
                  : 'border-[var(--border)] text-[var(--muted-foreground)] opacity-60',
              )}
            >
              <span className="h-2.5 w-2.5 rounded-full bg-[var(--acc2)]" aria-hidden="true" />
              <span>{secondaryLabel}</span>
            </button>
          )}
        </div>
        <span className="font-mono text-[11px] tabular-nums text-[var(--foreground)]">
          {hovered
            ? `${hovered.label}: ${hovered.valueLabel ?? formatValue(hovered.value)}${
                hasSecondary && hovered.secondaryValue !== undefined
                  ? ` · ${secondaryLabel}: ${hovered.secondaryLabel ?? formatValue(hovered.secondaryValue)}`
                  : ''
              }`
            : 'Hover a column for crosshair & values'}
        </span>
      </div>

      <div className="relative w-full overflow-x-auto">
        {hovered && (
          <div
            className="pointer-events-none absolute top-1 z-10 -translate-x-1/2 rounded-[var(--radius-md)] border border-[var(--line-strong)] bg-[var(--glass2)] px-3 py-2 text-xs shadow-lg backdrop-blur-md"
            style={{ left: `${hoveredXPercent}%` }}
          >
            <p className="font-semibold text-[var(--foreground)] whitespace-nowrap">{hovered.label}</p>
            <div className="mt-0.5 flex items-center gap-3 font-mono text-[11px] tabular-nums">
              {showPrimary && (
                <span className="text-[var(--primary)] font-semibold">
                  {primaryLabel}: {hovered.valueLabel ?? formatValue(hovered.value)}
                </span>
              )}
              {hasSecondary && showSecondary && hovered.secondaryValue !== undefined && (
                <span className="text-[var(--acc2)] font-semibold">
                  {secondaryLabel}: {hovered.secondaryLabel ?? formatValue(hovered.secondaryValue)}
                </span>
              )}
            </div>
            {hovered.detail && (
              <p className="mt-0.5 text-[11px] text-[var(--muted-foreground)] whitespace-nowrap">
                {hovered.detail}
              </p>
            )}
          </div>
        )}

        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={ariaLabel}
          className="h-64 w-full min-w-[420px] select-none"
        >
          <defs>
            <linearGradient id={`${gradId}-p`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="var(--acc)" />
              <stop offset="100%" stopColor="#1e3a8a" />
            </linearGradient>
            <linearGradient id={`${gradId}-s`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="var(--acc2)" />
              <stop offset="100%" stopColor="#0369a1" />
            </linearGradient>
          </defs>

          {ticks.map((ratio) => {
            const y = padTop + chartH - ratio * chartH;
            const tickVal = Math.round(ratio * maxVal);
            return (
              <g key={ratio}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="var(--border)"
                  strokeDasharray={ratio === 0 ? undefined : '3 3'}
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-[var(--muted-foreground)] font-mono text-[10px]"
                >
                  {formatValue(tickVal)}
                </text>
              </g>
            );
          })}

          {items.map((item, idx) => {
            const centerX = padLeft + groupW * idx + groupW / 2;
            const twoVisible = hasSecondary && showPrimary && showSecondary;
            const barW = twoVisible
              ? Math.min(24, Math.max(12, groupW * 0.28))
              : Math.min(38, Math.max(16, groupW * 0.42));
            const gap = twoVisible ? 5 : 0;

            const h1 = showPrimary ? Math.max(3, (item.value / maxVal) * chartH) : 0;
            const y1 = padTop + chartH - h1;
            const x1 = twoVisible ? centerX - barW - gap / 2 : centerX - barW / 2;

            const h2 =
              hasSecondary && showSecondary && item.secondaryValue !== undefined
                ? Math.max(3, (item.secondaryValue / maxVal) * chartH)
                : 0;
            const y2 = padTop + chartH - h2;
            const x2 = twoVisible ? centerX + gap / 2 : centerX - barW / 2;

            const isHovered = hoveredIdx === idx;

            return (
              <g
                key={item.id}
                tabIndex={0}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                onFocus={() => setHoveredIdx(idx)}
                onBlur={() => setHoveredIdx(null)}
                className="cursor-pointer outline-none"
              >
                <rect
                  x={padLeft + groupW * idx + 2}
                  y={padTop}
                  width={Math.max(0, groupW - 4)}
                  height={chartH}
                  rx={8}
                  fill={isHovered ? 'var(--accent-surface)' : 'transparent'}
                />

                {isHovered && (
                  <line
                    x1={centerX}
                    y1={padTop}
                    x2={centerX}
                    y2={padTop + chartH}
                    stroke="var(--primary)"
                    strokeWidth={1.25}
                    strokeDasharray="3 3"
                  />
                )}

                {showPrimary && (
                  <>
                    <rect
                      x={x1}
                      y={y1}
                      width={barW}
                      height={h1}
                      rx={5}
                      fill={item.color ?? `url(#${gradId}-p)`}
                      opacity={hoveredIdx === null || isHovered ? 1 : 0.6}
                    />
                    <text
                      x={x1 + barW / 2}
                      y={y1 - 6}
                      textAnchor="middle"
                      className="fill-[var(--foreground)] font-mono text-[10px] font-semibold"
                    >
                      {item.valueLabel ?? formatValue(item.value)}
                    </text>
                  </>
                )}

                {hasSecondary && showSecondary && item.secondaryValue !== undefined && (
                  <>
                    <rect
                      x={x2}
                      y={y2}
                      width={barW}
                      height={h2}
                      rx={5}
                      fill={`url(#${gradId}-s)`}
                      opacity={hoveredIdx === null || isHovered ? 1 : 0.6}
                    />
                    <text
                      x={x2 + barW / 2}
                      y={y2 - 6}
                      textAnchor="middle"
                      className="fill-[var(--acc2)] font-mono text-[10px] font-semibold"
                    >
                      {item.secondaryLabel ?? formatValue(item.secondaryValue)}
                    </text>
                  </>
                )}

                <text
                  x={centerX}
                  y={padTop + chartH + 18}
                  textAnchor="middle"
                  className={cn(
                    'text-[11px] font-medium',
                    isHovered ? 'fill-[var(--foreground)] font-semibold' : 'fill-[var(--muted-foreground)]',
                  )}
                >
                  {item.shortLabel ?? item.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

/* ============================================================================
 * 1. Dual-Series Smooth Area-Line Trend Chart (Crosshair + Series Toggles)
 * ========================================================================== */

export interface AreaTrendPoint {
  id: string;
  label: string;
  shortLabel?: string;
  primaryValue: number;
  secondaryValue?: number;
  primaryLabel?: string;
  secondaryLabel?: string;
  meta?: string;
  detail?: string;
}

function buildSmoothSvgPath(coords: ReadonlyArray<{ x: number; y: number }>): string {
  if (coords.length === 0) return '';
  if (coords.length === 1) return `M ${coords[0]!.x.toFixed(1)} ${coords[0]!.y.toFixed(1)}`;
  let d = `M ${coords[0]!.x.toFixed(1)} ${coords[0]!.y.toFixed(1)}`;
  for (let i = 0; i < coords.length - 1; i++) {
    const p0 = coords[i]!;
    const p1 = coords[i + 1]!;
    const cx = ((p0.x + p1.x) / 2).toFixed(1);
    d += ` C ${cx} ${p0.y.toFixed(1)}, ${cx} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  return d;
}

export function AreaLineTrendChart({
  points,
  primaryLabel,
  secondaryLabel,
  formatValue = (v) => String(v),
  ariaLabel,
}: {
  points: readonly AreaTrendPoint[];
  primaryLabel: string;
  secondaryLabel?: string;
  formatValue?: (val: number) => string;
  ariaLabel: string;
}) {
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const [showPrimary, setShowPrimary] = useState(true);
  const [showSecondary, setShowSecondary] = useState(true);
  const gradId = useId();

  const hasSecondary = Boolean(secondaryLabel) && points.some((p) => p.secondaryValue !== undefined);

  const maxVal = useMemo(() => {
    const raw = Math.max(
      1,
      ...points.flatMap((p) => [
        showPrimary ? p.primaryValue : 0,
        hasSecondary && showSecondary ? (p.secondaryValue ?? 0) : 0,
      ]),
    );
    return raw * 1.18;
  }, [points, showPrimary, showSecondary, hasSecondary]);

  const width = 640;
  const height = 270;
  const padLeft = 52;
  const padRight = 28;
  const padTop = 28;
  const padBottom = 48;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;
  const baselineY = padTop + chartH;

  const coords = useMemo(() => {
    const count = Math.max(1, points.length);
    return points.map((p, idx) => {
      const x =
        count === 1 ? padLeft + chartW / 2 : padLeft + (idx / (count - 1)) * chartW;
      const y1 = padTop + chartH - (Math.max(0, p.primaryValue) / maxVal) * chartH;
      const y2 =
        hasSecondary && p.secondaryValue !== undefined
          ? padTop + chartH - (Math.max(0, p.secondaryValue) / maxVal) * chartH
          : null;
      return { ...p, idx, x, y1, y2 };
    });
  }, [points, chartW, chartH, maxVal, hasSecondary]);

  const primaryLinePath = buildSmoothSvgPath(coords.map((c) => ({ x: c.x, y: c.y1 })));
  const primaryAreaPath =
    coords.length >= 2
      ? `${primaryLinePath} L ${coords[coords.length - 1]!.x.toFixed(1)} ${baselineY.toFixed(1)} L ${coords[0]!.x.toFixed(1)} ${baselineY.toFixed(1)} Z`
      : '';

  const secondaryCoords = coords
    .filter((c): c is typeof c & { y2: number } => c.y2 !== null)
    .map((c) => ({ x: c.x, y: c.y2 }));
  const secondaryLinePath = buildSmoothSvgPath(secondaryCoords);
  const secondaryAreaPath =
    secondaryCoords.length >= 2
      ? `${secondaryLinePath} L ${secondaryCoords[secondaryCoords.length - 1]!.x.toFixed(1)} ${baselineY.toFixed(1)} L ${secondaryCoords[0]!.x.toFixed(1)} ${baselineY.toFixed(1)} Z`
      : '';

  const activePoint = activeIdx !== null ? coords[activeIdx] ?? null : null;
  const tooltipLeftPct = activePoint
    ? Math.max(20, Math.min(80, (activePoint.x / width) * 100))
    : 50;

  const togglePrimary = () => {
    if (showPrimary && (!hasSecondary || !showSecondary)) return;
    setShowPrimary((prev) => !prev);
  };

  const toggleSecondary = () => {
    if (showSecondary && !showPrimary) return;
    setShowSecondary((prev) => !prev);
  };

  const ticks = [0, 0.25, 0.5, 0.75, 1];

  return (
    <div className="space-y-3" role="region" aria-label={ariaLabel}>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted-foreground)]">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={showPrimary}
            onClick={togglePrimary}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
              showPrimary
                ? 'border-[var(--line-strong)] bg-[var(--accent-surface)] text-[var(--foreground)]'
                : 'border-[var(--border)] text-[var(--muted-foreground)] opacity-60',
            )}
          >
            <span className="h-2.5 w-2.5 rounded-full bg-[var(--primary)]" aria-hidden="true" />
            <span>{primaryLabel}</span>
          </button>
          {hasSecondary && secondaryLabel && (
            <button
              type="button"
              aria-pressed={showSecondary}
              onClick={toggleSecondary}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
                showSecondary
                  ? 'border-[var(--line-strong)] bg-[var(--surface-muted)] text-[var(--foreground)]'
                  : 'border-[var(--border)] text-[var(--muted-foreground)] opacity-60',
              )}
            >
              <span className="h-2.5 w-2.5 rounded-full bg-[var(--acc2)]" aria-hidden="true" />
              <span>{secondaryLabel}</span>
            </button>
          )}
        </div>
        <span className="font-mono text-[11px] tabular-nums text-[var(--foreground)]">
          {activePoint
            ? `${activePoint.label} · ${activePoint.primaryLabel ?? formatValue(activePoint.primaryValue)}`
            : 'Sweep crosshair across points to inspect'}
        </span>
      </div>

      <div className="relative w-full overflow-x-auto">
        {activePoint && (
          <div
            className="pointer-events-none absolute top-1 z-10 -translate-x-1/2 rounded-[var(--radius-md)] border border-[var(--line-strong)] bg-[var(--glass2)] px-3 py-2 text-xs shadow-lg backdrop-blur-md"
            style={{ left: `${tooltipLeftPct}%` }}
          >
            <div className="flex items-center justify-between gap-3">
              <span className="font-semibold text-[var(--foreground)] whitespace-nowrap">
                {activePoint.label}
              </span>
              {activePoint.meta && (
                <span className="font-mono text-[10px] text-[var(--muted-foreground)] whitespace-nowrap">
                  {activePoint.meta}
                </span>
              )}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-3 font-mono text-[11px] tabular-nums">
              {showPrimary && (
                <span className="font-semibold text-[var(--primary)]">
                  {primaryLabel}: {activePoint.primaryLabel ?? formatValue(activePoint.primaryValue)}
                </span>
              )}
              {hasSecondary && showSecondary && activePoint.secondaryValue !== undefined && (
                <span className="font-semibold text-[var(--acc2)]">
                  {secondaryLabel}: {activePoint.secondaryLabel ?? formatValue(activePoint.secondaryValue)}
                </span>
              )}
            </div>
            {activePoint.detail && (
              <p className="mt-0.5 text-[11px] text-[var(--muted-foreground)] whitespace-nowrap">
                {activePoint.detail}
              </p>
            )}
          </div>
        )}

        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={ariaLabel}
          className="h-64 w-full min-w-[400px] select-none"
        >
          <defs>
            <linearGradient id={`${gradId}-area-p`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="var(--acc)" stopOpacity="0.34" />
              <stop offset="100%" stopColor="var(--acc)" stopOpacity="0.02" />
            </linearGradient>
            <linearGradient id={`${gradId}-area-s`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="var(--acc2)" stopOpacity="0.24" />
              <stop offset="100%" stopColor="var(--acc2)" stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {ticks.map((ratio) => {
            const y = padTop + chartH - ratio * chartH;
            const tickVal = Math.round(ratio * maxVal);
            return (
              <g key={ratio}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="var(--border)"
                  strokeDasharray={ratio === 0 ? undefined : '3 3'}
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-[var(--muted-foreground)] font-mono text-[10px]"
                >
                  {formatValue(tickVal)}
                </text>
              </g>
            );
          })}

          {hasSecondary && showSecondary && secondaryAreaPath && (
            <path d={secondaryAreaPath} fill={`url(#${gradId}-area-s)`} />
          )}
          {showPrimary && primaryAreaPath && (
            <path d={primaryAreaPath} fill={`url(#${gradId}-area-p)`} />
          )}

          {hasSecondary && showSecondary && secondaryLinePath && (
            <path
              d={secondaryLinePath}
              fill="none"
              stroke="var(--acc2)"
              strokeWidth={2.5}
              strokeDasharray="6 4"
              strokeLinecap="round"
            />
          )}
          {showPrimary && primaryLinePath && (
            <path
              d={primaryLinePath}
              fill="none"
              stroke="var(--acc)"
              strokeWidth={3}
              strokeLinecap="round"
            />
          )}

          {activePoint && (
            <line
              x1={activePoint.x}
              y1={padTop}
              x2={activePoint.x}
              y2={baselineY}
              stroke="var(--primary)"
              strokeWidth={1.5}
              strokeDasharray="3 3"
            />
          )}

          {coords.map((pt) => {
            const isHovered = activeIdx === pt.idx;
            const hitWidth = Math.max(44, chartW / Math.max(1, coords.length));
            return (
              <g
                key={pt.id}
                tabIndex={0}
                onMouseEnter={() => setActiveIdx(pt.idx)}
                onMouseLeave={() => setActiveIdx(null)}
                onFocus={() => setActiveIdx(pt.idx)}
                onBlur={() => setActiveIdx(null)}
                className="cursor-pointer outline-none"
              >
                <rect
                  x={pt.x - hitWidth / 2}
                  y={padTop}
                  width={hitWidth}
                  height={chartH}
                  fill="transparent"
                />

                {hasSecondary && showSecondary && pt.y2 !== null && (
                  <>
                    <circle
                      cx={pt.x}
                      cy={pt.y2}
                      r={isHovered ? 6 : 4.5}
                      fill="var(--glass2)"
                      stroke="var(--acc2)"
                      strokeWidth={2.5}
                    />
                    <text
                      x={pt.x}
                      y={pt.y2 - 10}
                      textAnchor="middle"
                      className="fill-[var(--acc2)] font-mono text-[10px] font-semibold"
                    >
                      {pt.secondaryLabel ?? formatValue(pt.secondaryValue ?? 0)}
                    </text>
                  </>
                )}

                {showPrimary && (
                  <>
                    <circle
                      cx={pt.x}
                      cy={pt.y1}
                      r={isHovered ? 6.5 : 5}
                      fill="var(--acc)"
                      stroke="#ffffff"
                      strokeWidth={2}
                    />
                    <text
                      x={pt.x}
                      y={pt.y1 - 10}
                      textAnchor="middle"
                      className="fill-[var(--foreground)] font-mono text-[10px] font-bold"
                    >
                      {pt.primaryLabel ?? formatValue(pt.primaryValue)}
                    </text>
                  </>
                )}

                <text
                  x={pt.x}
                  y={baselineY + 18}
                  textAnchor="middle"
                  className={cn(
                    'text-[11px] font-medium',
                    isHovered ? 'fill-[var(--foreground)] font-bold' : 'fill-[var(--muted-foreground)]',
                  )}
                >
                  {pt.shortLabel ?? pt.label}
                </text>
                {pt.meta && (
                  <text
                    x={pt.x}
                    y={baselineY + 32}
                    textAnchor="middle"
                    className="fill-[var(--muted-foreground)] font-mono text-[9.5px]"
                  >
                    {pt.meta}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

/* ============================================================================
 * 2. Range Dumbbell Chart (Min / Avg CTC → Peak CTC Compensation Spreads)
 * ========================================================================== */

export interface RangeDumbbellDatum {
  id: string;
  label: string;
  minValue: number;
  maxValue: number;
  minLabel?: string;
  maxLabel?: string;
  meta?: string;
  detail?: string;
}

export function RangeDumbbellChart({
  items,
  minSeriesLabel = 'Avg / Base',
  maxSeriesLabel = 'Peak',
  formatValue = (v) => String(v),
  ariaLabel,
}: {
  items: readonly RangeDumbbellDatum[];
  minSeriesLabel?: string;
  maxSeriesLabel?: string;
  formatValue?: (val: number) => string;
  ariaLabel: string;
}) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [showMin, setShowMin] = useState(true);
  const [showMax, setShowMax] = useState(true);

  const scaleMax = useMemo(() => {
    const raw = Math.max(1, ...items.flatMap((i) => [i.minValue, i.maxValue]));
    return Math.ceil(raw * 1.12);
  }, [items]);

  const hovered = items.find((i) => i.id === hoveredId) ?? null;
  const ticks = [0, 0.25, 0.5, 0.75, 1];

  return (
    <div className="space-y-3" role="region" aria-label={ariaLabel}>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted-foreground)]">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={showMin}
            onClick={() => {
              if (showMin && !showMax) return;
              setShowMin((prev) => !prev);
            }}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
              showMin
                ? 'border-[var(--line-strong)] bg-[var(--accent-surface)] text-[var(--foreground)]'
                : 'border-[var(--border)] text-[var(--muted-foreground)] opacity-60',
            )}
          >
            <span className="h-2.5 w-2.5 rounded-full bg-[var(--primary)]" aria-hidden="true" />
            <span>{minSeriesLabel}</span>
          </button>
          <button
            type="button"
            aria-pressed={showMax}
            onClick={() => {
              if (showMax && !showMin) return;
              setShowMax((prev) => !prev);
            }}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
              showMax
                ? 'border-[var(--line-strong)] bg-[var(--surface-muted)] text-[var(--foreground)]'
                : 'border-[var(--border)] text-[var(--muted-foreground)] opacity-60',
            )}
          >
            <span
              className="h-2.5 w-2.5 rounded-full border-2 border-[var(--acc2)] bg-[#ffffff]"
              aria-hidden="true"
            />
            <span>{maxSeriesLabel}</span>
          </button>
        </div>
        <span className="font-mono text-[11px] tabular-nums text-[var(--foreground)]">
          {hovered
            ? `${hovered.label}: ${hovered.minLabel ?? formatValue(hovered.minValue)} → ${hovered.maxLabel ?? formatValue(hovered.maxValue)}`
            : 'Hover a track to inspect exact spread'}
        </span>
      </div>

      {/* Axis header */}
      <div className="hidden sm:grid sm:grid-cols-12 sm:items-center sm:gap-3 px-3 text-[10px] font-mono tabular-nums text-[var(--muted-foreground)]">
        <div className="sm:col-span-4">Employer / Role</div>
        <div className="sm:col-span-6 relative h-4">
          {ticks.map((t) => (
            <span
              key={t}
              className="absolute top-0 -translate-x-1/2"
              style={{ left: `${t * 100}%` }}
            >
              {formatValue(Math.round(scaleMax * t))}
            </span>
          ))}
        </div>
        <div className="sm:col-span-2 text-right">Span</div>
      </div>

      <div className="space-y-2">
        {items.map((item) => {
          const leftPct = Math.max(2, Math.min(98, (Math.min(item.minValue, item.maxValue) / scaleMax) * 100));
          const rightPct = Math.max(2, Math.min(98, (Math.max(item.minValue, item.maxValue) / scaleMax) * 100));
          const isHovered = hoveredId === item.id;

          return (
            <div
              key={item.id}
              tabIndex={0}
              onMouseEnter={() => setHoveredId(item.id)}
              onMouseLeave={() => setHoveredId(null)}
              onFocus={() => setHoveredId(item.id)}
              onBlur={() => setHoveredId(null)}
              className={cn(
                'grid grid-cols-1 sm:grid-cols-12 items-center gap-2 sm:gap-3 rounded-[var(--radius-md)] border px-3.5 py-2.5 transition-colors outline-none',
                isHovered
                  ? 'border-[var(--primary)] bg-[var(--accent-surface)]'
                  : 'border-[var(--border)] bg-[var(--surface-elevated)]',
              )}
            >
              <div className="sm:col-span-4 min-w-0">
                <p className="truncate text-xs font-semibold text-[var(--foreground)]">{item.label}</p>
                {(item.meta || item.detail) && (
                  <p className="truncate text-[11px] text-[var(--muted-foreground)]">
                    {item.meta ?? item.detail}
                  </p>
                )}
              </div>

              <div className="sm:col-span-6 relative flex h-6 items-center">
                <div className="h-[2px] w-full rounded-full bg-[var(--border)]" />
                {showMin && showMax && (
                  <div
                    className="absolute top-1/2 h-2 -translate-y-1/2 rounded-full"
                    style={{
                      left: `${leftPct}%`,
                      width: `${Math.max(2, rightPct - leftPct)}%`,
                      background: 'linear-gradient(90deg, var(--acc), var(--acc2))',
                      boxShadow: isHovered ? '0 0 12px var(--glow)' : undefined,
                    }}
                  />
                )}
                {showMin && (
                  <span
                    className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--primary)] ring-2 ring-[var(--surface-elevated)]"
                    style={{ left: `${leftPct}%` }}
                    title={`${minSeriesLabel}: ${item.minLabel ?? formatValue(item.minValue)}`}
                  />
                )}
                {showMax && (
                  <span
                    className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[var(--acc2)] bg-[#ffffff] shadow-sm"
                    style={{ left: `${rightPct}%` }}
                    title={`${maxSeriesLabel}: ${item.maxLabel ?? formatValue(item.maxValue)}`}
                  />
                )}
              </div>

              <div className="sm:col-span-2 text-right font-mono text-xs font-semibold tabular-nums text-[var(--foreground)]">
                {showMin && showMax
                  ? `${item.minLabel ?? formatValue(item.minValue)} – ${item.maxLabel ?? formatValue(item.maxValue)}`
                  : showMin
                    ? (item.minLabel ?? formatValue(item.minValue))
                    : (item.maxLabel ?? formatValue(item.maxValue))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ============================================================================
 * 3. Proportional Funnel Flow Chart (Sequential Steps OR Multi-Stage Rows)
 * ========================================================================== */

export interface FunnelStep {
  id: string;
  label: string;
  count: number;
  detail?: string;
}

export interface FunnelCompanyRow {
  id: string;
  label: string;
  applicants: number;
  inProgress: number;
  offers: number;
  accepted: number;
  rejected?: number;
  conversionRatePercent: number;
  detail?: string;
}

export function FunnelFlowChart({
  steps,
  rows,
  ariaLabel,
}: {
  steps?: readonly FunnelStep[];
  rows?: readonly FunnelCompanyRow[];
  ariaLabel: string;
}) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [showInProgress, setShowInProgress] = useState(true);
  const [showOffers, setShowOffers] = useState(true);
  const [showRejected, setShowRejected] = useState(false);

  if (steps && steps.length > 0) {
    const maxStep = Math.max(1, ...steps.map((s) => s.count));
    const hoveredStep = steps.find((s) => s.id === hoveredId) ?? null;

    return (
      <div className="space-y-3" role="region" aria-label={ariaLabel}>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted-foreground)]">
          <span>Sequential Conversion Flow</span>
          <span className="font-mono text-[11px] tabular-nums text-[var(--foreground)]">
            {hoveredStep
              ? `${hoveredStep.label}: ${hoveredStep.count}${hoveredStep.detail ? ` · ${hoveredStep.detail}` : ''}`
              : 'Hover a stage band for step conversion'}
          </span>
        </div>

        <div className="space-y-2">
          {steps.map((step, idx) => {
            const widthPct = Math.max(14, Math.round((step.count / maxStep) * 100));
            const prevCount = idx > 0 ? steps[idx - 1]!.count : step.count;
            const retentionPct =
              idx === 0 ? 100 : prevCount > 0 ? Math.round((step.count / prevCount) * 100) : 0;
            const isHovered = hoveredId === step.id;

            return (
              <div
                key={step.id}
                tabIndex={0}
                onMouseEnter={() => setHoveredId(step.id)}
                onMouseLeave={() => setHoveredId(null)}
                onFocus={() => setHoveredId(step.id)}
                onBlur={() => setHoveredId(null)}
                className={cn(
                  'rounded-[var(--radius-md)] border px-3 py-2.5 transition-colors outline-none',
                  isHovered
                    ? 'border-[var(--primary)] bg-[var(--accent-surface)]'
                    : 'border-[var(--border)] bg-[var(--surface-elevated)]',
                )}
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[var(--foreground)]">
                    {idx + 1}. {step.label}
                  </span>
                  <div className="flex items-center gap-2 font-mono tabular-nums">
                    <span className="font-bold text-[var(--foreground)]">{step.count}</span>
                    {idx > 0 && (
                      <span className="text-[11px] text-[var(--primary)]">
                        {retentionPct}% step conv.
                      </span>
                    )}
                  </div>
                </div>
                <div className="mt-2 flex items-center justify-center">
                  <div className="h-5 w-full rounded-md bg-[var(--surface-muted)] p-0.5 flex items-center justify-center">
                    <div
                      className="h-full rounded transition-all duration-200"
                      style={{
                        width: `${widthPct}%`,
                        background:
                          idx % 2 === 0
                            ? 'linear-gradient(90deg, #1d4ed8, #38bdf8)'
                            : 'linear-gradient(90deg, #2563eb, #60a5fa)',
                        boxShadow: isHovered ? '0 0 14px var(--glow)' : undefined,
                      }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  const companyRows = rows ?? [];
  const maxApplicants = Math.max(1, ...companyRows.map((r) => r.applicants));
  const hoveredRow = companyRows.find((r) => r.id === hoveredId) ?? null;

  return (
    <div className="space-y-3" role="region" aria-label={ariaLabel}>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted-foreground)]">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--foreground)]">
            <span className="h-2.5 w-2.5 rounded-sm bg-[var(--border-strong)]" aria-hidden="true" />
            <span>Applicants</span>
          </span>
          <button
            type="button"
            aria-pressed={showInProgress}
            onClick={() => setShowInProgress((prev) => !prev)}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
              showInProgress
                ? 'border-[var(--line-strong)] bg-[var(--accent-surface)] text-[var(--foreground)]'
                : 'border-[var(--border)] text-[var(--muted-foreground)] opacity-60',
            )}
          >
            <span className="h-2.5 w-2.5 rounded-sm bg-[var(--primary)]" aria-hidden="true" />
            <span>Shortlisted / Intv</span>
          </button>
          <button
            type="button"
            aria-pressed={showOffers}
            onClick={() => setShowOffers((prev) => !prev)}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
              showOffers
                ? 'border-[var(--line-strong)] bg-[var(--surface-muted)] text-[var(--foreground)]'
                : 'border-[var(--border)] text-[var(--muted-foreground)] opacity-60',
            )}
          >
            <span className="h-2.5 w-2.5 rounded-sm bg-[var(--acc2)]" aria-hidden="true" />
            <span>Offers Extended</span>
          </button>
          <button
            type="button"
            aria-pressed={showRejected}
            onClick={() => setShowRejected((prev) => !prev)}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
              showRejected
                ? 'border-[var(--line-strong)] bg-[var(--surface-muted)] text-[var(--foreground)]'
                : 'border-[var(--border)] text-[var(--muted-foreground)] opacity-60',
            )}
          >
            <span className="h-2.5 w-2.5 rounded-sm bg-[var(--muted-foreground)]" aria-hidden="true" />
            <span>Rejected</span>
          </button>
        </div>
        <span className="font-mono text-[11px] tabular-nums text-[var(--foreground)]">
          {hoveredRow
            ? `${hoveredRow.label}: ${hoveredRow.applicants} apps → ${hoveredRow.offers} offers (${hoveredRow.conversionRatePercent}% conv.)`
            : 'Toggle stages or hover a company lane'}
        </span>
      </div>

      <div className="space-y-2.5">
        {companyRows.map((row) => {
          const totalPct = Math.max(4, Math.round((row.applicants / maxApplicants) * 100));
          const activePct = Math.round(((row.inProgress + row.offers) / maxApplicants) * 100);
          const offersPct = Math.round((row.offers / maxApplicants) * 100);
          const rejectedPct = Math.round(((row.rejected ?? 0) / maxApplicants) * 100);
          const isHovered = hoveredId === row.id;

          return (
            <div
              key={row.id}
              tabIndex={0}
              onMouseEnter={() => setHoveredId(row.id)}
              onMouseLeave={() => setHoveredId(null)}
              onFocus={() => setHoveredId(row.id)}
              onBlur={() => setHoveredId(null)}
              className={cn(
                'rounded-[var(--radius-md)] border px-3.5 py-2.5 transition-colors outline-none',
                isHovered
                  ? 'border-[var(--primary)] bg-[var(--accent-surface)]'
                  : 'border-[var(--border)] bg-[var(--surface-elevated)]',
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[var(--foreground)]">{row.label}</span>
                <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums">
                  <span>{row.applicants} apps</span>
                  <span aria-hidden="true" className="text-[var(--muted-foreground)]">→</span>
                  <span className="font-semibold text-[var(--primary)]">
                    {row.offers} offers ({row.accepted} acc)
                  </span>
                  <span aria-hidden="true" className="text-[var(--muted-foreground)]">·</span>
                  <span className="font-bold text-[var(--foreground)]">
                    {row.conversionRatePercent}%
                  </span>
                </div>
              </div>

              <div className="relative mt-2 h-4 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
                {/* Total applicants envelope */}
                <div
                  className="absolute inset-y-0 left-0 rounded-full bg-[var(--border-strong)]/40 transition-all duration-200"
                  style={{ width: `${totalPct}%` }}
                />
                {/* Shortlisted / Interviewing flow */}
                {showInProgress && activePct > 0 && (
                  <div
                    className="absolute inset-y-0 left-0 rounded-full bg-[var(--primary)] transition-all duration-200"
                    style={{ width: `${Math.max(3, activePct)}%` }}
                  />
                )}
                {/* Offers extended bright core */}
                {showOffers && offersPct > 0 && (
                  <div
                    className="absolute inset-y-0 left-0 rounded-full transition-all duration-200"
                    style={{
                      width: `${Math.max(3, offersPct)}%`,
                      background: 'linear-gradient(90deg, #38bdf8, #ffffff)',
                      boxShadow: '0 0 10px rgba(56, 189, 248, 0.7)',
                    }}
                  />
                )}
                {/* Optional rejected overlay bar at tail */}
                {showRejected && rejectedPct > 0 && (
                  <div
                    className="absolute inset-y-0 right-0 rounded-full bg-[var(--muted-foreground)]/45 transition-all duration-200"
                    style={{ width: `${rejectedPct}%` }}
                  />
                )}
              </div>

              {row.detail && (
                <p className="mt-1.5 text-[11px] text-[var(--muted-foreground)] truncate">
                  {row.detail}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export interface DonutSlice {
  id: string;
  label: string;
  value: number;
  color: string;
  detail?: string;
}

export function DonutBreakdownChart({
  slices,
  centerLabel,
  centerValue,
  ariaLabel,
}: {
  slices: readonly DonutSlice[];
  centerLabel: string;
  centerValue: string | number;
  ariaLabel: string;
}) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const total = useMemo(
    () => slices.reduce((sum, s) => sum + Math.max(0, s.value), 0),
    [slices],
  );

  const radius = 56;
  const strokeWidth = 18;
  const circumference = 2 * Math.PI * radius;

  const segments = useMemo(() => {
    let cumulative = 0;
    return slices.map((slice) => {
      const share = total > 0 ? slice.value / total : 0;
      const dashLen = share * circumference;
      const dashOffset = -cumulative * circumference;
      cumulative += share;
      return {
        ...slice,
        sharePercent: total > 0 ? Math.round(share * 100) : 0,
        dashLen,
        dashOffset,
      };
    });
  }, [slices, total, circumference]);

  return (
    <div
      role="region"
      aria-label={ariaLabel}
      className="grid grid-cols-1 gap-5 sm:grid-cols-12 items-center"
    >
      <div className="sm:col-span-5 flex justify-center">
        <div className="relative h-40 w-40">
          <svg viewBox="0 0 160 160" role="img" aria-label={ariaLabel} className="h-full w-full -rotate-90">
            <circle
              cx="80"
              cy="80"
              r={radius}
              fill="none"
              stroke="var(--border)"
              strokeWidth={strokeWidth}
            />
            {segments.map((seg) => {
              const isHighlighted = activeId === null || activeId === seg.id;
              return (
                <circle
                  key={seg.id}
                  cx="80"
                  cy="80"
                  r={radius}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth={activeId === seg.id ? strokeWidth + 3 : strokeWidth}
                  strokeDasharray={`${seg.dashLen} ${circumference}`}
                  strokeDashoffset={seg.dashOffset}
                  opacity={isHighlighted ? 1 : 0.35}
                  onMouseEnter={() => setActiveId(seg.id)}
                  onMouseLeave={() => setActiveId(null)}
                  className="cursor-pointer transition-opacity duration-150"
                />
              );
            })}
          </svg>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="font-mono text-xl font-bold tabular-nums text-[var(--foreground)]">
              {centerValue}
            </span>
            <span className="text-[11px] text-[var(--muted-foreground)]">{centerLabel}</span>
          </div>
        </div>
      </div>

      <ul className="sm:col-span-7 divide-y divide-[var(--border)]">
        {segments.map((seg) => (
          <li
            key={seg.id}
            onMouseEnter={() => setActiveId(seg.id)}
            onMouseLeave={() => setActiveId(null)}
            className={cn(
              'flex items-center justify-between gap-3 py-2 px-2 rounded-[var(--radius-sm)] transition-colors cursor-default',
              activeId === seg.id && 'bg-[var(--surface-muted)]',
            )}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className="h-2.5 w-2.5 rounded-full shrink-0"
                style={{ backgroundColor: seg.color }}
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-[var(--foreground)]">{seg.label}</p>
                {seg.detail && (
                  <p className="truncate text-[11px] text-[var(--muted-foreground)]">{seg.detail}</p>
                )}
              </div>
            </div>
            <div className="font-mono text-xs tabular-nums shrink-0 text-right">
              <span className="font-semibold text-[var(--foreground)]">{seg.value}</span>
              <span className="ml-1.5 text-[var(--muted-foreground)]">({seg.sharePercent}%)</span>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

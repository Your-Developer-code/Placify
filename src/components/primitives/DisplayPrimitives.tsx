import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { cn } from '../../lib/cn.ts';
import { usePointerTilt } from '../../lib/motion.ts';

export interface AvatarProps {
  name: string;
  src?: string | null;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const AVATAR_SIZE: Readonly<Record<'sm' | 'md' | 'lg', string>> = {
  sm: 'h-8 w-8 text-xs',
  md: 'h-10 w-10 text-sm',
  lg: 'h-14 w-14 text-base',
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  const first = parts[0]?.[0] ?? 'P';
  const last = parts.length > 1 ? parts[parts.length - 1]?.[0] ?? '' : '';
  return `${first}${last}`.toUpperCase();
}

export function Avatar({ name, src, size = 'md', className }: AvatarProps) {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [src]);

  return (
    <div
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-[var(--border)] bg-[var(--surface-muted)] font-semibold text-[var(--foreground)]',
        AVATAR_SIZE[size],
        className,
      )}
      aria-label={name}
    >
      {src && !imgError ? (
        <img
          src={src}
          alt={name}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <span aria-hidden="true">{getInitials(name)}</span>
      )}
    </div>
  );
}

export type SemanticTone = 'neutral' | 'primary' | 'success' | 'warning' | 'error' | 'info';

export interface BadgeProps {
  tone?: SemanticTone;
  label: string;
  className?: string;
}

const BADGE_CLASSES: Readonly<Record<SemanticTone, string>> = {
  neutral: 'bg-[var(--surface)] text-[var(--foreground)] border-[var(--border)]',
  primary: 'bg-[var(--accent-surface)] text-[var(--accent-foreground)] border-[var(--primary)]/25',
  success: 'bg-[var(--success-surface)] text-[var(--success)] border-[var(--success-border)]',
  warning: 'bg-[var(--warning-surface)] text-[var(--warning)] border-[var(--warning-border)]',
  error: 'bg-[var(--error-surface)] text-[var(--error)] border-[var(--error-border)]',
  info: 'bg-[var(--info-surface)] text-[var(--info)] border-[var(--info-border)]',
};

const DOT_CLASSES: Readonly<Record<SemanticTone, string>> = {
  neutral: 'bg-[var(--muted-foreground)]',
  primary: 'bg-[var(--primary)]',
  success: 'bg-[var(--success)]',
  warning: 'bg-[var(--warning)]',
  error: 'bg-[var(--error)]',
  info: 'bg-[var(--info)]',
};

function ToneIcon({ tone }: { tone: SemanticTone }) {
  if (tone === 'success') return <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  if (tone === 'warning') return <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  if (tone === 'error') return <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  if (tone === 'info' || tone === 'primary') return <Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  return null;
}

export function Badge({ tone = 'neutral', label, className }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap shrink-0',
        BADGE_CLASSES[tone],
        className,
      )}
    >
      <span
        className={cn('h-2 w-2 rounded-full shrink-0', DOT_CLASSES[tone])}
        aria-hidden="true"
      />
      <span>{label}</span>
    </span>
  );
}

export interface ChipProps {
  label: string;
  active?: boolean;
  onClick?: () => void;
  onRemove?: () => void;
  className?: string;
}

export function Chip({ label, active, onClick, onRemove, className }: ChipProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors',
        active
          ? 'border-transparent bg-[var(--primary)] text-[var(--primary-foreground)] font-semibold'
          : 'border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)] hover:border-[var(--border-strong)]',
        className,
      )}
    >
      {onClick ? (
        <button
          type="button"
          onClick={onClick}
          className="cursor-pointer hover:underline"
        >
          {label}
        </button>
      ) : (
        <span>{label}</span>
      )}
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove ${label}`}
          className="ml-0.5 rounded-full p-0.5 hover:bg-[var(--surface-muted)] cursor-pointer"
        >
          <X className="h-3 w-3" aria-hidden="true" />
        </button>
      )}
    </span>
  );
}

export function Spinner({ label = 'Loading' }: { label?: string }) {
  return (
    <span role="status" className="inline-flex items-center gap-2 text-sm text-[var(--muted-foreground)]">
      <span
        className="h-4 w-4 animate-spin rounded-full border-2 border-[var(--primary)] border-t-transparent"
        aria-hidden="true"
      />
      <span className="sr-only">{label}</span>
    </span>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'animate-pulse rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface-muted)]',
        className,
      )}
    />
  );
}

export interface ProgressBarProps {
  value: number;
  max?: number;
  label: string;
  showValue?: boolean;
  className?: string;
}

export function ProgressBar({
  value,
  max = 100,
  label,
  showValue = true,
  className,
}: ProgressBarProps) {
  const percentage = Math.max(0, Math.min(100, Math.round((value / max) * 100)));

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-[var(--foreground)]">{label}</span>
        {showValue && (
          <span className="font-mono tabular-nums text-[var(--muted-foreground)]">
            {percentage}%
          </span>
        )}
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuenow={percentage}
        aria-valuemin={0}
        aria-valuemax={100}
        className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--border)]"
      >
        <div
          className="bar-fill-animated h-full rounded-full transition-[width] duration-[var(--duration-normal)]"
          style={{ width: `${percentage}%` }}
        />
      </div>
    </div>
  );
}

export function Divider({ className }: { className?: string }) {
  return <hr className={cn('my-4 border-0 border-t border-[var(--border)]', className)} />;
}

export interface AlertProps {
  tone?: Exclude<SemanticTone, 'neutral' | 'primary'>;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}

export function Alert({
  tone = 'info',
  title,
  description,
  action,
  className,
}: AlertProps) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn(
        'flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-[var(--radius-lg)] border px-4 py-3 text-sm backdrop-blur-md',
        BADGE_CLASSES[tone],
        className,
      )}
    >
      <div className="flex items-start gap-2.5">
        <span className="mt-0.5">
          <ToneIcon tone={tone} />
        </span>
        <div>
          <p className="font-semibold text-[var(--foreground)]">{title}</p>
          {description && (
            <p className="mt-0.5 text-xs text-[var(--muted-foreground)]">{description}</p>
          )}
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export interface SurfaceCardProps {
  children: ReactNode;
  className?: string;
  padding?: 'none' | 'sm' | 'md' | 'lg';
  variant?: 'glass' | 'panel';
  tilt?: boolean;
  staggerMs?: number;
}

const CARD_PADDING: Readonly<Record<'none' | 'sm' | 'md' | 'lg', string>> = {
  none: 'p-0',
  sm: 'p-4',
  md: 'p-5 sm:p-6',
  lg: 'p-6 sm:p-8',
};

export function SurfaceCard({
  children,
  className,
  padding = 'md',
  variant = 'glass',
  tilt = false,
  staggerMs,
}: SurfaceCardProps) {
  const { ref, onPointerMove, onPointerLeave, isTiltActive } = usePointerTilt<HTMLElement>(
    variant === 'glass' && tilt,
  );
  const style: CSSProperties | undefined =
    staggerMs !== undefined ? ({ '--d': `${staggerMs}ms` } as CSSProperties) : undefined;

  return (
    <section
      ref={ref}
      data-tilt={isTiltActive ? '' : undefined}
      onPointerMove={isTiltActive ? onPointerMove : undefined}
      onPointerLeave={isTiltActive ? onPointerLeave : undefined}
      style={style}
      className={cn(
        variant === 'panel' ? 'panel' : 'glass-card',
        staggerMs !== undefined && 'rise',
        CARD_PADDING[padding],
        className,
      )}
    >
      {children}
    </section>
  );
}

import { AlertOctagon, Inbox, RefreshCw } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '../../lib/cn.ts';
import { Button } from './Button.tsx';

export interface EmptyStateProps {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  icon?: ReactNode;
  className?: string;
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
  icon,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        'glass-card flex flex-col items-center justify-center border-dashed border-[var(--border-strong)] px-6 py-12 text-center',
        className,
      )}
    >
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface-muted)] text-[var(--muted-foreground)]">
        {icon ?? <Inbox className="h-5 w-5" aria-hidden="true" />}
      </div>
      <h3 className="text-base font-semibold text-[var(--foreground)]">{title}</h3>
      <p className="mt-1 max-w-md text-sm text-[var(--muted-foreground)]">{description}</p>
      {actionLabel && onAction && (
        <div className="mt-5">
          <Button variant="primary" size="sm" onClick={onAction}>
            {actionLabel}
          </Button>
        </div>
      )}
    </div>
  );
}

export interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
  onGoHome?: () => void;
  className?: string;
}

export function ErrorState({
  title = 'Unable to load this section',
  message,
  onRetry,
  onGoHome,
  className,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={cn(
        'flex flex-col items-center justify-center rounded-[var(--radius-lg)] border border-[var(--error-border)] bg-[var(--error-surface)] px-6 py-10 text-center backdrop-blur-md',
        className,
      )}
    >
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-[var(--surface-elevated)] text-[var(--error)]">
        <AlertOctagon className="h-5 w-5" aria-hidden="true" />
      </div>
      <h3 className="text-base font-semibold text-[var(--foreground)]">{title}</h3>
      <p className="mt-1 max-w-md text-sm text-[var(--muted-foreground)]">{message}</p>
      {(onRetry || onGoHome) && (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          {onRetry && (
            <Button
              variant="primary"
              size="sm"
              leftIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={onRetry}
            >
              Try Again
            </Button>
          )}
          {onGoHome && (
            <Button variant="outline" size="sm" onClick={onGoHome}>
              Return to Overview
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

export function SkipLink({ targetId = 'main-content' }: { targetId?: string }) {
  return (
    <a
      href={`#${targetId}`}
      className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[var(--z-tooltip)] focus:rounded-full focus:bg-[var(--primary)] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-[var(--primary-foreground)] focus:shadow-[var(--shadow-lg)]"
    >
      Skip to main content
    </a>
  );
}

export type HeadingLevel = 1 | 2 | 3 | 4 | 5 | 6;

export interface HeadingProps {
  level?: HeadingLevel;
  children: ReactNode;
  className?: string;
}

const HEADING_SIZE: Readonly<Record<HeadingLevel, string>> = {
  1: 'text-2xl sm:text-3xl font-bold tracking-tight',
  2: 'text-lg sm:text-xl font-semibold tracking-tight',
  3: 'text-base font-semibold',
  4: 'text-sm font-semibold',
  5: 'text-sm font-medium',
  6: 'text-xs font-semibold tracking-wide uppercase',
};

export function Heading({ level = 2, children, className }: HeadingProps) {
  const Tag = `h${level}` as const;
  return (
    <Tag className={cn('text-[var(--foreground)]', HEADING_SIZE[level], className)}>
      {children}
    </Tag>
  );
}

export function Text({
  children,
  muted = false,
  size = 'sm',
  className,
}: {
  children: ReactNode;
  muted?: boolean;
  size?: 'xs' | 'sm' | 'base';
  className?: string;
}) {
  return (
    <p
      className={cn(
        muted ? 'text-[var(--muted-foreground)]' : 'text-[var(--foreground)]',
        size === 'xs' && 'text-xs leading-relaxed',
        size === 'sm' && 'text-sm leading-relaxed',
        size === 'base' && 'text-base leading-relaxed',
        className,
      )}
    >
      {children}
    </p>
  );
}

export function MonoMetric({
  value,
  className,
}: {
  value: string | number;
  className?: string;
}) {
  return (
    <span className={cn('font-mono tabular-nums tracking-tight text-[var(--foreground)]', className)}>
      {value}
    </span>
  );
}

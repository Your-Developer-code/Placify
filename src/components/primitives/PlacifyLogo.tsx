import { useState } from 'react';
import { cn } from '../../lib/cn.ts';

export interface PlacifyLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  campusEdition?: boolean;
  inlineCampus?: boolean;
  className?: string;
}

const ICON_SIZES: Readonly<Record<NonNullable<PlacifyLogoProps['size']>, string>> = {
  sm: 'h-7 w-7',
  md: 'h-8 w-8',
  lg: 'h-10 w-10',
};

const WORDMARK_SIZES: Readonly<Record<NonNullable<PlacifyLogoProps['size']>, string>> = {
  sm: 'text-base',
  md: 'text-lg',
  lg: 'text-2xl',
};

const CAMPUS_TITLE_SIZES: Readonly<Record<NonNullable<PlacifyLogoProps['size']>, string>> = {
  sm: 'text-sm sm:text-[15px]',
  md: 'text-base sm:text-lg',
  lg: 'text-lg sm:text-xl',
};

export function PlacifyLogo({
  size = 'md',
  showWordmark = true,
  campusEdition = false,
  inlineCampus = false,
  className,
}: PlacifyLogoProps) {
  const [imgError, setImgError] = useState(false);

  return (
    <span className={cn('inline-flex items-center gap-2.5 shrink-0 select-none', className)}>
      {!imgError ? (
        <img
          src="/placify-emblem.png"
          alt="Placify emblem"
          decoding="async"
          onError={() => setImgError(true)}
          className={cn(
            ICON_SIZES[size],
            'shrink-0 rounded-[10px] object-cover ring-1 ring-white/15 shadow-[0_0_16px_var(--glow)]',
          )}
        />
      ) : (
        <span
          aria-hidden="true"
          className={cn(
            ICON_SIZES[size],
            'crest-mark inline-flex shrink-0 items-center justify-center rounded-[10px] font-[var(--font-display)] text-sm font-extrabold text-white',
          )}
        >
          P
        </span>
      )}

      {showWordmark &&
        (campusEdition ? (
          inlineCampus ? (
            <span className="inline-flex items-baseline gap-1.5 leading-none">
              <span
                className={cn(
                  'font-[var(--font-display)] font-bold tracking-tight text-[var(--foreground)] whitespace-nowrap leading-none',
                  CAMPUS_TITLE_SIZES[size],
                )}
              >
                Placify
              </span>
              <span className="hidden sm:inline text-[11px] font-medium text-[var(--muted-foreground)] whitespace-nowrap leading-none">
                · KLE Tech
              </span>
            </span>
          ) : (
            <span className="flex flex-col leading-none">
              <span
                className={cn(
                  'font-[var(--font-display)] font-bold tracking-tight text-[var(--foreground)] whitespace-nowrap leading-none',
                  CAMPUS_TITLE_SIZES[size],
                )}
              >
                Placify
              </span>
              <span className="mt-1 text-[10px] font-semibold tracking-[0.04em] text-[var(--muted-foreground)] whitespace-nowrap leading-none">
                KLE Tech · Hubballi
              </span>
            </span>
          )
        ) : (
          <span
            className={cn(
              'font-[var(--font-display)] font-bold tracking-tight text-[var(--foreground)] whitespace-nowrap',
              WORDMARK_SIZES[size],
            )}
          >
            Placify
          </span>
        ))}
    </span>
  );
}

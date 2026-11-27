import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '../../lib/cn.ts';
import { Tooltip } from './Tooltip.tsx';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  isLoading?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  disabledReason?: string;
}

const VARIANT_CLASSES: Readonly<Record<ButtonVariant, string>> = {
  primary:
    'btn-gradient border border-transparent',
  secondary:
    'bg-[var(--secondary)] text-[var(--secondary-foreground)] hover:opacity-90 border border-transparent font-semibold',
  outline:
    'bg-[var(--glass2)] text-[var(--foreground)] border border-[var(--border)] hover:border-[var(--border-strong)] hover:-translate-y-0.5 backdrop-blur-md',
  ghost:
    'bg-transparent text-[var(--muted-foreground)] hover:bg-[var(--surface)] hover:text-[var(--foreground)] border border-transparent',
  danger:
    'bg-[var(--error)] text-white hover:opacity-90 border border-transparent font-semibold',
};

const SIZE_CLASSES: Readonly<Record<ButtonSize, string>> = {
  sm: 'min-h-[38px] px-3.5 py-1.5 text-xs gap-1.5 rounded-[12px]',
  md: 'min-h-[44px] px-4 py-2 text-sm gap-2 rounded-[14px]',
  lg: 'min-h-[46px] px-5 py-2.5 text-sm gap-2 rounded-[14px]',
};

export function Button({
  variant = 'primary',
  size = 'md',
  isLoading = false,
  leftIcon,
  rightIcon,
  disabled,
  disabledReason,
  className,
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  const isDisabled = Boolean(disabled || isLoading);
  const resolvedTooltip =
    disabledReason ?? (isLoading ? 'Processing request, please wait' : 'Action currently unavailable');

  const buttonNode = (
    <button
      type={type}
      disabled={isDisabled}
      aria-busy={isLoading || undefined}
      className={cn(
        'inline-flex items-center justify-center rounded-full font-medium whitespace-nowrap shrink-0 transition-[background-color,color,border-color,transform] duration-[var(--duration-fast)] ease-[var(--ease-swiss)] cursor-pointer disabled:cursor-not-allowed disabled:opacity-55',
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        className,
      )}
      {...rest}
    >
      {isLoading ? (
        <span
          className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent"
          aria-hidden="true"
        />
      ) : (
        leftIcon
      )}
      <span>{children}</span>
      {!isLoading && rightIcon}
    </button>
  );

  if (isDisabled) {
    return (
      <Tooltip content={resolvedTooltip}>
        <span tabIndex={0} className="inline-flex">
          {buttonNode}
        </span>
      </Tooltip>
    );
  }

  return buttonNode;
}

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon: ReactNode;
  disabledReason?: string;
}

const ICON_SIZE_CLASSES: Readonly<Record<ButtonSize, string>> = {
  sm: 'h-10 w-10',
  md: 'h-11 w-11',
  lg: 'h-11 w-11',
};

export function IconButton({
  label,
  variant = 'ghost',
  size = 'md',
  icon,
  disabled,
  disabledReason,
  className,
  type = 'button',
  ...rest
}: IconButtonProps) {
  const buttonNode = (
    <button
      type={type}
      aria-label={label}
      disabled={disabled}
      className={cn(
        'inline-flex items-center justify-center rounded-full shrink-0 transition-colors duration-[var(--duration-fast)] cursor-pointer disabled:cursor-not-allowed disabled:opacity-55',
        VARIANT_CLASSES[variant],
        ICON_SIZE_CLASSES[size],
        className,
      )}
      {...rest}
    >
      {icon}
    </button>
  );

  if (disabled) {
    return (
      <Tooltip content={disabledReason ?? `${label} (currently unavailable)`}>
        <span tabIndex={0} className="inline-flex">
          {buttonNode}
        </span>
      </Tooltip>
    );
  }

  return (
    <Tooltip content={label}>
      {buttonNode}
    </Tooltip>
  );
}

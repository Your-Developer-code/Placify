import { ChevronDown } from 'lucide-react';
import {
  useId,
  type InputHTMLAttributes,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { cn } from '../../lib/cn.ts';
import { Tooltip } from './Tooltip.tsx';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string;
  hint?: string;
  disabledReason?: string;
}

export function Input({
  label,
  error,
  hint,
  disabled,
  disabledReason,
  id,
  className,
  required,
  ...rest
}: InputProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const errorId = `${inputId}-error`;
  const hintId = `${inputId}-hint`;

  const describedBy = [error ? errorId : null, hint ? hintId : null]
    .filter(Boolean)
    .join(' ') || undefined;

  const inputEl = (
    <input
      id={inputId}
      disabled={disabled}
      required={required}
      aria-invalid={error ? true : undefined}
      aria-describedby={describedBy}
      className={cn(
        'w-full min-h-[44px] rounded-[var(--radius-md)] border bg-[var(--surface-elevated)] px-3.5 py-2 text-sm text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] transition-colors duration-[var(--duration-fast)] disabled:cursor-not-allowed disabled:bg-[var(--surface-muted)] disabled:opacity-70',
        error ? 'border-[var(--error)]' : 'border-[var(--border)] hover:border-[var(--border-strong)]',
        className,
      )}
      {...rest}
    />
  );

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={inputId} className="text-sm font-medium text-[var(--foreground)]">
        {label}
        {required && (
          <span className="ml-1 text-[var(--error)]" aria-hidden="true">
            *
          </span>
        )}
      </label>
      {disabled ? (
        <Tooltip content={disabledReason ?? `${label} is read-only`}>
          <div className="w-full">{inputEl}</div>
        </Tooltip>
      ) : (
        inputEl
      )}
      {hint && !error && (
        <p id={hintId} className="text-xs text-[var(--muted-foreground)]">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} role="alert" className="text-xs font-medium text-[var(--error)]">
          {error}
        </p>
      )}
    </div>
  );
}

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label: string;
  error?: string;
  hint?: string;
  disabledReason?: string;
}

export function Textarea({
  label,
  error,
  hint,
  disabled,
  disabledReason,
  id,
  className,
  required,
  ...rest
}: TextareaProps) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const errorId = `${fieldId}-error`;
  const hintId = `${fieldId}-hint`;
  const describedBy = [error ? errorId : null, hint ? hintId : null]
    .filter(Boolean)
    .join(' ') || undefined;

  const field = (
    <textarea
      id={fieldId}
      disabled={disabled}
      required={required}
      aria-invalid={error ? true : undefined}
      aria-describedby={describedBy}
      className={cn(
        'w-full min-h-[96px] rounded-[var(--radius-md)] border bg-[var(--surface-elevated)] px-3.5 py-2.5 text-sm text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] transition-colors duration-[var(--duration-fast)] disabled:cursor-not-allowed disabled:bg-[var(--surface-muted)] disabled:opacity-70',
        error ? 'border-[var(--error)]' : 'border-[var(--border)] hover:border-[var(--border-strong)]',
        className,
      )}
      {...rest}
    />
  );

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={fieldId} className="text-sm font-medium text-[var(--foreground)]">
        {label}
        {required && (
          <span className="ml-1 text-[var(--error)]" aria-hidden="true">
            *
          </span>
        )}
      </label>
      {disabled ? (
        <Tooltip content={disabledReason ?? `${label} cannot be edited`}>
          <div className="w-full">{field}</div>
        </Tooltip>
      ) : (
        field
      )}
      {hint && !error && (
        <p id={hintId} className="text-xs text-[var(--muted-foreground)]">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} role="alert" className="text-xs font-medium text-[var(--error)]">
          {error}
        </p>
      )}
    </div>
  );
}

export interface SelectOption {
  value: string;
  label: string;
}

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  options: readonly SelectOption[];
  error?: string;
  disabledReason?: string;
}

export function Select({
  label,
  options,
  error,
  disabled,
  disabledReason,
  id,
  className,
  required,
  ...rest
}: SelectProps) {
  const generatedId = useId();
  const selectId = id ?? generatedId;
  const errorId = `${selectId}-error`;

  const selectEl = (
    <div className="relative w-full">
      <select
        id={selectId}
        disabled={disabled}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        className={cn(
          'w-full min-h-[44px] appearance-none rounded-[var(--radius-md)] border bg-[var(--surface-elevated)] pl-3.5 pr-9 py-2 text-sm text-[var(--foreground)] transition-colors duration-[var(--duration-fast)] disabled:cursor-not-allowed disabled:bg-[var(--surface-muted)] disabled:opacity-70',
          error ? 'border-[var(--error)]' : 'border-[var(--border)] hover:border-[var(--border-strong)]',
          className,
        )}
        {...rest}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <ChevronDown
        aria-hidden="true"
        className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted-foreground)]"
      />
    </div>
  );

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={selectId} className="text-sm font-medium text-[var(--foreground)]">
        {label}
      </label>
      {disabled ? (
        <Tooltip content={disabledReason ?? `${label} selection is locked`}>
          <div className="w-full">{selectEl}</div>
        </Tooltip>
      ) : (
        selectEl
      )}
      {error && (
        <p id={errorId} role="alert" className="text-xs font-medium text-[var(--error)]">
          {error}
        </p>
      )}
    </div>
  );
}

export interface CheckboxProps {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  disabledReason?: string;
  id?: string;
}

export function Checkbox({
  label,
  description,
  checked,
  onChange,
  disabled,
  disabledReason,
  id,
}: CheckboxProps) {
  const generatedId = useId();
  const checkboxId = id ?? generatedId;

  const content = (
    <label
      htmlFor={checkboxId}
      className={cn(
        'flex items-start gap-3 select-none min-h-[44px] py-1.5',
        disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
      )}
    >
      <input
        id={checkboxId}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-0.5 h-4 w-4 rounded-[var(--radius-sm)] border-[var(--border-strong)] accent-[var(--primary)]"
      />
      <span className="flex flex-col">
        <span className="text-sm font-medium text-[var(--foreground)]">{label}</span>
        {description && (
          <span className="text-xs text-[var(--muted-foreground)]">{description}</span>
        )}
      </span>
    </label>
  );

  if (disabled) {
    return (
      <Tooltip content={disabledReason ?? `${label} is locked by policy`}>
        <span tabIndex={0} className="inline-flex">
          {content}
        </span>
      </Tooltip>
    );
  }

  return content;
}

export interface RadioOption {
  value: string;
  label: string;
  description?: string;
}

export interface RadioGroupProps {
  legend: string;
  name: string;
  value: string;
  options: readonly RadioOption[];
  onChange: (value: string) => void;
  disabled?: boolean;
}

export function RadioGroup({
  legend,
  name,
  value,
  options,
  onChange,
  disabled,
}: RadioGroupProps) {
  return (
    <fieldset className="flex flex-col gap-2.5 border-0 p-0 m-0" disabled={disabled}>
      <legend className="text-sm font-medium text-[var(--foreground)] mb-1">{legend}</legend>
      {options.map((opt) => (
        <label
          key={opt.value}
          className={cn(
            'flex items-start gap-3 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-elevated)] px-3.5 py-2.5 transition-colors',
            value === opt.value && 'border-[var(--primary)] bg-[var(--accent-surface)]',
            disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
          )}
        >
          <input
            type="radio"
            name={name}
            value={opt.value}
            checked={value === opt.value}
            onChange={() => onChange(opt.value)}
            className="mt-0.5 h-4 w-4 accent-[var(--primary)]"
          />
          <span className="flex flex-col">
            <span className="text-sm font-medium text-[var(--foreground)]">{opt.label}</span>
            {opt.description && (
              <span className="text-xs text-[var(--muted-foreground)]">{opt.description}</span>
            )}
          </span>
        </label>
      ))}
    </fieldset>
  );
}

export interface SwitchProps {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  disabledReason?: string;
  id?: string;
}

export function Switch({
  label,
  description,
  checked,
  onChange,
  disabled,
  disabledReason,
  id,
}: SwitchProps) {
  const generatedId = useId();
  const switchId = id ?? generatedId;

  const buttonEl = (
    <button
      id={switchId}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border border-transparent transition-colors duration-[var(--duration-fast)] cursor-pointer disabled:cursor-not-allowed disabled:opacity-50',
        checked ? 'bg-[var(--primary)]' : 'bg-[var(--border-strong)]',
      )}
    >
      <span
        className={cn(
          'inline-block h-5 w-5 transform rounded-full bg-[var(--primary-foreground)] shadow-[var(--shadow-sm)] transition-transform duration-[var(--duration-fast)]',
          checked ? 'translate-x-6' : 'translate-x-1',
        )}
      />
    </button>
  );

  return (
    <div className="flex items-center justify-between gap-4 py-1">
      <div className="flex flex-col">
        <label htmlFor={switchId} className="text-sm font-medium text-[var(--foreground)]">
          {label}
        </label>
        {description && (
          <span className="text-xs text-[var(--muted-foreground)]">{description}</span>
        )}
      </div>
      {disabled ? (
        <Tooltip content={disabledReason ?? `${label} setting cannot be modified`}>
          <span tabIndex={0} className="inline-flex">
            {buttonEl}
          </span>
        </Tooltip>
      ) : (
        buttonEl
      )}
    </div>
  );
}

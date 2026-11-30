import { ChevronDown, ChevronRight, Check } from 'lucide-react';
import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { cn } from '../../lib/cn.ts';

export interface BreadcrumbItem {
  label: string;
  to?: string;
}

export function Breadcrumbs({ items }: { items: readonly BreadcrumbItem[] }) {
  return (
    <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-[var(--muted-foreground)]">
      {items.map((item, idx) => {
        const isLast = idx === items.length - 1;
        return (
          <span key={item.label} className="inline-flex items-center gap-1.5 whitespace-nowrap">
            {idx > 0 && <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
            {isLast || !item.to ? (
              <span
                aria-current={isLast ? 'page' : undefined}
                className={cn(isLast && 'font-semibold text-[var(--foreground)]')}
              >
                {item.label}
              </span>
            ) : (
              <Link to={item.to} className="hover:text-[var(--foreground)] hover:underline">
                {item.label}
              </Link>
            )}
          </span>
        );
      })}
    </nav>
  );
}

export interface StepItem {
  id: string;
  label: string;
  description?: string;
}

export function Stepper({
  steps,
  activeStepIndex,
}: {
  steps: readonly StepItem[];
  activeStepIndex: number;
}) {
  return (
    <ol aria-label="Workflow steps" className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
      {steps.map((step, idx) => {
        const isDone = idx < activeStepIndex;
        const isCurrent = idx === activeStepIndex;
        return (
          <li key={step.id} className="flex items-center gap-2.5">
            <span
              className={cn(
                'flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-mono font-semibold',
                isDone && 'border-[var(--success)] bg-[var(--success)] text-white',
                isCurrent && 'border-[var(--primary)] bg-[var(--primary)] text-[var(--primary-foreground)]',
                !isDone && !isCurrent && 'border-[var(--border-strong)] bg-[var(--surface-elevated)] text-[var(--muted-foreground)]',
              )}
              aria-current={isCurrent ? 'step' : undefined}
            >
              {isDone ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : idx + 1}
            </span>
            <div className="min-w-0">
              <p
                className={cn(
                  'text-xs font-semibold',
                  isCurrent || isDone ? 'text-[var(--foreground)]' : 'text-[var(--muted-foreground)]',
                )}
              >
                {step.label}
              </p>
              {step.description && (
                <p className="text-[11px] text-[var(--muted-foreground)]">{step.description}</p>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export interface TimelineEvent {
  id: string;
  title: string;
  timestamp: string;
  detail?: string;
}

export function TimelineFeed({ events }: { events: readonly TimelineEvent[] }) {
  return (
    <ol className="space-y-4 border-l border-[var(--border-strong)] pl-5">
      {events.map((event) => (
        <li key={event.id} className="relative">
          <span
            aria-hidden="true"
            className="absolute -left-[25px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-[var(--primary)] bg-[var(--surface-elevated)]"
          />
          <p className="text-sm font-medium text-[var(--foreground)]">{event.title}</p>
          <p className="font-mono text-xs tabular-nums text-[var(--muted-foreground)]">
            {event.timestamp}
          </p>
          {event.detail && (
            <p className="mt-1 text-xs text-[var(--muted-foreground)]">{event.detail}</p>
          )}
        </li>
      ))}
    </ol>
  );
}

export interface HubTabOption<T extends string = string> {
  id: T;
  label: string;
  icon?: ReactNode;
  count?: number | string;
  disabled?: boolean;
}

export interface HubTabBarProps<T extends string = string> {
  tabs: readonly HubTabOption<T>[];
  activeId: T;
  onChange: (id: T) => void;
  ariaLabel: string;
  size?: 'md' | 'sm';
  rightSlot?: ReactNode;
  className?: string;
}

export function HubTabBar<T extends string = string>({
  tabs,
  activeId,
  onChange,
  ariaLabel,
  size = 'md',
  rightSlot,
  className,
}: HubTabBarProps<T>) {
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const baseId = useId();

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const enabledIndices = tabs
      .map((tab, idx) => (!tab.disabled ? idx : -1))
      .filter((idx) => idx >= 0);
    if (enabledIndices.length <= 1) return;

    const currentPos = enabledIndices.indexOf(index);
    let nextIdx: number | undefined;
    if (event.key === 'ArrowRight') {
      nextIdx = enabledIndices[(currentPos + 1) % enabledIndices.length];
    } else if (event.key === 'ArrowLeft') {
      nextIdx = enabledIndices[(currentPos - 1 + enabledIndices.length) % enabledIndices.length];
    } else if (event.key === 'Home') {
      nextIdx = enabledIndices[0];
    } else if (event.key === 'End') {
      nextIdx = enabledIndices[enabledIndices.length - 1];
    }

    if (nextIdx !== undefined) {
      event.preventDefault();
      const targetTab = tabs[nextIdx];
      if (targetTab) {
        onChange(targetTab.id);
        tabRefs.current[nextIdx]?.focus();
      }
    }
  };

  return (
    <div className={cn('flex flex-wrap items-center justify-between gap-3', className)}>
      <div
        role="tablist"
        aria-label={ariaLabel}
        className={cn('seg', size === 'sm' && 'seg-sm')}
      >
        {tabs.map((tab, index) => {
          const isSelected = tab.id === activeId;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                tabRefs.current[index] = el;
              }}
              id={`${baseId}-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={isSelected}
              data-active={isSelected}
              tabIndex={isSelected ? 0 : -1}
              disabled={tab.disabled}
              onClick={() => onChange(tab.id)}
              onKeyDown={(event) => handleKeyDown(event, index)}
            >
              {tab.icon}
              <span className="whitespace-nowrap">{tab.label}</span>
              {tab.count !== undefined && (
                <span className="font-mono text-xs tabular-nums opacity-80">
                  ({tab.count})
                </span>
              )}
            </button>
          );
        })}
      </div>
      {rightSlot && <div className="shrink-0">{rightSlot}</div>}
    </div>
  );
}

export interface TabDefinition {
  id: string;
  label: string;
  content: ReactNode;
}

export function Tabs({
  tabs,
  defaultTabId,
}: {
  tabs: readonly TabDefinition[];
  defaultTabId?: string;
}) {
  const [activeId, setActiveId] = useState<string>(defaultTabId ?? tabs[0]?.id ?? '');
  const baseId = useId();

  return (
    <div>
      <HubTabBar
        tabs={tabs.map((t) => ({ id: t.id, label: t.label }))}
        activeId={activeId}
        onChange={setActiveId}
        ariaLabel="Content sections"
      />
      {tabs.map((tab) => (
        <div
          key={tab.id}
          id={`${baseId}-panel-${tab.id}`}
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-${tab.id}`}
          hidden={tab.id !== activeId}
          className="pt-5"
        >
          {tab.content}
        </div>
      ))}
    </div>
  );
}

export interface AccordionItem {
  id: string;
  title: string;
  content: ReactNode;
}

export function Accordion({ items }: { items: readonly AccordionItem[] }) {
  const [openId, setOpenId] = useState<string | null>(items[0]?.id ?? null);
  const baseId = useId();

  return (
    <div className="glass-card divide-y divide-[var(--border)] overflow-hidden">
      {items.map((item) => {
        const isOpen = openId === item.id;
        return (
          <div key={item.id}>
            <button
              type="button"
              aria-expanded={isOpen}
              aria-controls={`${baseId}-acc-${item.id}`}
              onClick={() => setOpenId(isOpen ? null : item.id)}
              className="flex w-full min-h-[48px] items-center justify-between gap-4 px-5 py-4 text-left text-sm font-semibold text-[var(--foreground)] hover:bg-[var(--surface-muted)] cursor-pointer transition-colors"
            >
              <span>{item.title}</span>
              <ChevronDown
                aria-hidden="true"
                className={cn(
                  'h-4 w-4 shrink-0 text-[var(--muted-foreground)] transition-transform',
                  isOpen && 'rotate-180',
                )}
              />
            </button>
            {isOpen && (
              <div
                id={`${baseId}-acc-${item.id}`}
                className="border-t border-[var(--border)] px-5 py-4 text-sm text-[var(--muted-foreground)]"
              >
                {item.content}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

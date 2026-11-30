import { CheckCircle2, Info, X, AlertTriangle, AlertCircle } from 'lucide-react';
import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { cn } from '../../lib/cn.ts';
import { Button } from '../primitives/index.ts';

export type ToastTone = 'info' | 'success' | 'warning' | 'error';

export interface ToastItem {
  id: string;
  tone: ToastTone;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
}

interface ToastContextValue {
  pushToast: (toast: Omit<ToastItem, 'id'>) => void;
  dismissToast: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const TONE_CLASSES: Readonly<Record<ToastTone, string>> = {
  info: 'border-[var(--info-border)] bg-[var(--surface)]',
  success: 'border-[var(--success-border)] bg-[var(--surface)]',
  warning: 'border-[var(--warning-border)] bg-[var(--surface)]',
  error: 'border-[var(--error-border)] bg-[var(--surface)]',
};

function ToastIcon({ tone }: { tone: ToastTone }) {
  if (tone === 'success') return <CheckCircle2 className="h-4 w-4 text-[var(--success)] shrink-0" aria-hidden="true" />;
  if (tone === 'warning') return <AlertTriangle className="h-4 w-4 text-[var(--warning)] shrink-0" aria-hidden="true" />;
  if (tone === 'error') return <AlertCircle className="h-4 w-4 text-[var(--error)] shrink-0" aria-hidden="true" />;
  return <Info className="h-4 w-4 text-[var(--info)] shrink-0" aria-hidden="true" />;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismissToast = useCallback((id: string): void => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (toast: Omit<ToastItem, 'id'>): void => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
      window.setTimeout(() => {
        dismissToast(id);
      }, 5000);
    },
    [dismissToast],
  );

  return (
    <ToastContext.Provider value={{ pushToast, dismissToast }}>
      {children}
      <div
        aria-live="polite"
        aria-label="Notifications"
        className="pointer-events-none fixed bottom-20 md:bottom-4 inset-x-3 sm:inset-x-auto sm:right-4 z-[var(--z-toast)] flex sm:w-full sm:max-w-sm flex-col gap-2"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role={toast.tone === 'error' ? 'alert' : 'status'}
            className={cn(
              'glass-popover pointer-events-auto flex items-start justify-between gap-3 rounded-[var(--radius-lg)] border p-3.5',
              TONE_CLASSES[toast.tone],
            )}
          >
            <div className="flex items-start gap-2.5">
              <span className="mt-0.5">
                <ToastIcon tone={toast.tone} />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[var(--foreground)]">{toast.title}</p>
                {toast.description && (
                  <p className="mt-0.5 text-xs text-[var(--muted-foreground)]">
                    {toast.description}
                  </p>
                )}
                {toast.actionLabel && toast.onAction && (
                  <div className="mt-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        toast.onAction?.();
                        dismissToast(toast.id);
                      }}
                    >
                      {toast.actionLabel}
                    </Button>
                  </div>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Dismiss notification"
              className="rounded p-1 text-[var(--muted-foreground)] hover:bg-[var(--surface-muted)] hover:text-[var(--foreground)] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    return {
      pushToast: () => undefined,
      dismissToast: () => undefined,
    };
  }
  return ctx;
}
